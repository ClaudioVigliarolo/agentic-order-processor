import { useEffect, useMemo, useState } from 'react';

const API_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';

async function api(path, { token, ...options } = {}) {
  const headers = { 'Content-Type': 'application/json', ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${API_URL}${path}`, { ...options, headers });
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && token) {
      const expired = new Error('Your session expired. Please sign in again.');
      expired.authExpired = true;
      throw expired;
    }
    const detail = data?.detail;
    throw new Error(typeof detail === 'string' ? detail : detail?.message || 'Request failed.');
  }
  return data;
}

function formatMoney(euros) {
  return new Intl.NumberFormat('en-IE', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(euros);
}

function recipientFromSender(sender) {
  return sender.match(/<([^>]+)>/)?.[1] || sender;
}

function ExtractedDetails({ extraction }) {
  const products = extraction.products || [];
  const variants = (product) => Object.entries(product.variants || {})
    .filter(([, value]) => value)
    .map(([name, value]) => `${name}: ${value}`)
    .join(' · ');

  return (
    <div className="review-block">
      <h3>Extracted details</h3>
      <div className="extracted-summary">
        <div className="extracted-field">
          <span>Requested items</span>
          {products.length ? (
            <ul className="extracted-products">
              {products.map((product, index) => (
                <li key={`${product.name}-${index}`}>
                  <strong>{product.name}</strong>
                  <span>{product.quantity ? `Quantity: ${product.quantity}` : 'Quantity not provided'}</span>
                  {variants(product) && <span>{variants(product)}</span>}
                </li>
              ))}
            </ul>
          ) : <p className="extracted-value">No product identified</p>}
        </div>
        <div className="extracted-field">
          <span>Delivery address</span>
          <p className="extracted-value">{extraction.delivery_address || 'Not provided'}</p>
        </div>
        {extraction.delivery_date && <div className="extracted-field">
          <span>Requested delivery date</span>
          <p className="extracted-value">{extraction.delivery_date}</p>
        </div>}
        {extraction.missing_information?.length > 0 && <div className="extracted-field missing-field">
          <span>Still needed</span>
          <ul>{extraction.missing_information.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}</ul>
        </div>}
      </div>
    </div>
  );
}

function InventoryDetails({ items }) {
  const statusLabels = {
    available: 'Available',
    insufficient_stock: 'Not enough stock',
    not_found: 'Not in catalog',
    ambiguous: 'Needs product match',
    variant_review: 'Check variant',
    missing_quantity: 'Quantity needed',
  };

  return (
    <div className="review-block">
      <h3>Inventory check</h3>
      <ul className="inventory-results">
        {items.map((item, index) => (
          <li className="inventory-result" key={`${item.requested_name}-${index}`}>
            <div>
              <strong>{item.product_name || item.requested_name}</strong>
              {item.sku && <span className="inventory-sku">{item.sku}</span>}
              {item.note && <p>{item.note}</p>}
            </div>
            <div className="inventory-result-meta">
              {item.quantity > 0 && <span>Requested: {item.quantity}</span>}
              {item.available_quantity != null && <span>In stock: {item.available_quantity}</span>}
              <span className={`inventory-status ${item.status}`}>{statusLabels[item.status] || item.status.replaceAll('_', ' ')}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Login({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api('/api/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      onLogin(result.access_token, email);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-shell">
      <div className="login-card">
        <div className="brand-mark">OP</div>
        <p className="eyebrow">OWNER WORKSPACE</p>
        <h1>Review orders<br />before they go out.</h1>
        <p className="muted">Sign in to inspect AI-prepared orders and customer replies.</p>
        <form className="login-form" onSubmit={submit}>
          <label>
            Owner email
            <input
              autoComplete="username"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label>
            Password
            <input
              autoComplete="current-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          {error && <p className="alert error">{error}</p>}
          <button className="button primary full-width" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="login-footnote">Your access token stays in this browser tab.</p>
      </div>
      <aside className="login-aside">
        <div className="aside-orbit orbit-one" />
        <div className="aside-orbit orbit-two" />
        <p className="eyebrow">A HUMAN IN THE LOOP</p>
        <h2>Thoughtful automation.<br />Your final say.</h2>
        <p>Orders remain drafts until you approve or reject them. Review the customer message before either action sends it.</p>
        <div className="aside-step"><span>01</span> Review product and delivery details</div>
        <div className="aside-step"><span>02</span> Read the suggested customer reply</div>
        <div className="aside-step"><span>03</span> Approve or reject the order</div>
      </aside>
    </main>
  );
}

function OrderCard({ order, onAction, pending, replyEdits, setReplyEdits }) {
  const total = useMemo(
    () => order.items.reduce((sum, item) => sum + item.quantity * item.unit_price_euros, 0),
    [order.items],
  );
  const replyBody = replyEdits[order.id] ?? order.response_body ?? '';

  function confirmAction(action) {
    const prompt = action === 'approve'
      ? 'Approve this order and send the message above? Stock will be checked again and deducted.'
      : 'Reject this order and send the message above?';
    if (window.confirm(prompt)) onAction(order.id, action, replyBody);
  }

  return (
    <article className="order-card">
      <header className="order-header">
        <div>
          <div className="order-id-row">
            <span className="order-number">Order #{order.id}</span>
            <span className={`status-pill ${order.status}`}>{order.status}</span>
          </div>
          <p className="customer-email">{order.customer_email}</p>
        </div>
        <div className="order-date">
          <span>Created</span>
          <time dateTime={order.created_at}>
            {new Date(order.created_at).toLocaleString()}
          </time>
        </div>
      </header>

      <section className="order-section">
        <div className="section-heading">
          <span className="section-index">01</span>
          <h3>Order details</h3>
        </div>
        <div className="items-table">
          {order.items.map((item, index) => (
            <div className="item-row" key={`${item.sku}-${index}`}>
              <div>
                <strong>{item.product_name}</strong>
                <span className="sku">{item.sku}</span>
              </div>
              <span className="quantity">× {item.quantity}</span>
              <span className="item-total">{formatMoney(item.quantity * item.unit_price_euros)}</span>
            </div>
          ))}
          <div className="total-row"><span>Order total</span><strong>{formatMoney(total)}</strong></div>
        </div>
        <div className="delivery-box">
          <span className="delivery-icon">↗</span>
          <div><span className="detail-label">DELIVER TO</span><p>{order.delivery_address}</p></div>
        </div>
      </section>

      <section className="order-section response-section">
        <div className="section-heading">
          <span className="section-index">02</span>
          <h3>{order.email_sent_at ? 'Sent email' : order.status === 'draft' ? 'Customer email' : 'Suggested customer reply'}</h3>
          <span className={`ai-badge${order.email_sent_at ? ' sent-badge' : ''}`}>{order.email_sent_at ? 'SENT' : order.status === 'draft' ? 'EDIT BEFORE SEND' : 'NOT SENT'}</span>
        </div>
        {order.status === 'draft' && !order.email_sent_at ? (
          <div className="order-reply-editor">
            {order.response_subject && <div className="reply-subject"><span>SUBJECT</span>{order.response_subject}</div>}
            <textarea
              className="reply-editor"
              value={replyBody}
              onChange={(event) => setReplyEdits((edits) => ({ ...edits, [order.id]: event.target.value }))}
              aria-label={`Message to ${order.customer_email}`}
              placeholder="Write a message to the customer…"
            />
            <p className="reply-disclaimer">This message is sent when you approve or reject the order.</p>
          </div>
        ) : order.response_body ? (
          <div className="reply-preview">
            <div className="reply-subject"><span>SUBJECT</span>{order.response_subject}</div>
            <p>{order.response_body}</p>
          </div>
        ) : (
          <div className="alert warning">No reply draft is saved for this order.</div>
        )}
        {order.email_sent_at && <p className="sent-indicator">Sent {new Date(order.email_sent_at).toLocaleString()}</p>}
        {order.status !== 'draft' && !order.email_sent_at && <p className="reply-disclaimer">No sent email was recorded for this order.</p>}
      </section>

      {order.status === 'draft' && (
        <footer className="order-actions">
          <p>Approve or reject sends the message above. Approval also rechecks and deducts stock.</p>
          <div className="action-buttons">
            <button
              className="button quiet-danger"
              disabled={pending || !replyBody.trim()}
              onClick={() => confirmAction('reject')}
            >
              Reject
            </button>
            <button
              className="button primary"
              disabled={pending || !replyBody.trim()}
              onClick={() => confirmAction('approve')}
            >
              {pending ? 'Working…' : 'Approve order'} <span aria-hidden="true">→</span>
            </button>
          </div>
        </footer>
      )}
    </article>
  );
}

function Dashboard({ token, ownerEmail, onLogout }) {
  const [orders, setOrders] = useState([]);
  const [reviewCases, setReviewCases] = useState([]);
  const [filter, setFilter] = useState('draft');
  const [loading, setLoading] = useState(true);
  const [pendingId, setPendingId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [replyEdits, setReplyEdits] = useState({});

  async function loadOrders() {
    setLoading(true);
    setError('');
    try {
      if (filter === 'review') {
        setReviewCases(await api('/api/review-cases', { token }));
        setOrders([]);
      } else {
        const query = filter === 'all' ? '' : `?status=${encodeURIComponent(filter)}`;
        setOrders(await api(`/api/orders${query}`, { token }));
        setReviewCases([]);
      }
    } catch (err) {
      if (err.authExpired) onLogout();
      else setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadOrders(); }, [filter, token]);

  async function takeAction(orderId, action, body) {
    setPendingId(orderId);
    setError('');
    setNotice('');
    try {
      await api(`/api/orders/${orderId}/${action}`, {
        method: 'POST', token, body: JSON.stringify({ body }),
      });
      setNotice(action === 'approve'
        ? `Order #${orderId} approved. Stock was updated and the email was sent.`
        : `Order #${orderId} rejected and the email was sent.`);
      await loadOrders();
    } catch (err) {
      if (err.authExpired) onLogout();
      else setError(err.message);
    } finally {
      setPendingId(null);
    }
  }

  async function sendReply(item) {
    const body = replyEdits[item.message_id] ?? item.reply_body ?? '';
    setPendingId(item.message_id);
    setError('');
    setNotice('');
    try {
      const result = await api(`/api/review-cases/${encodeURIComponent(item.message_id)}/send`, {
        method: 'POST', token, body: JSON.stringify({ body }),
      });
      setReviewCases((items) => items.map((entry) => entry.message_id === item.message_id
        ? { ...entry, sent_at: new Date().toISOString(), reply_body: body }
        : entry));
      setNotice(`Reply sent to ${result.recipient}.`);
    } catch (err) {
      if (err.authExpired) onLogout();
      else setError(err.message);
    } finally {
      setPendingId(null);
    }
  }

  const drafts = orders.filter((order) => order.status === 'draft').length;
  const shownCount = filter === 'review' ? reviewCases.length : orders.length;

  return (
    <div className="dashboard-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Order review home"><span className="brand-mark small">OP</span><span>Order <b>review</b></span></a>
        <div className="topbar-right">
          <span className="owner-label"><span className="online-dot" />{ownerEmail}</span>
          <button className="button logout-button" onClick={onLogout}>Sign out</button>
        </div>
      </header>

      <main id="top" className="dashboard-main">
        <section className="page-intro">
          <div>
            <p className="eyebrow">ORDER MANAGEMENT</p>
            <h1>Good work starts<br />with a careful review.</h1>
            <p className="muted">Inspect each request and its suggested reply before you decide.</p>
          </div>
          <div className="summary-card"><span className="summary-icon">◎</span><div><strong>{drafts}</strong><span>drafts to review</span></div></div>
        </section>

        <div className="workflow-notice"><span>!</span><p><strong>Your action sends the message.</strong> Approving or rejecting a draft order sends its edited message. Human review replies are sent only after you edit and click Send.</p></div>

        <div className="list-toolbar">
          <div className="list-heading">
            <div className="list-heading-title">
              <h2>{filter === 'review' ? 'Human review queue' : filter === 'all' ? 'All orders' : filter === 'draft' ? 'Draft orders' : filter === 'confirmed' ? 'Confirmed orders' : 'Rejected orders'}</h2>
              <span className="result-count">{shownCount} shown</span>
            </div>
          </div>
          <nav className="filter-control" aria-label="Show">
            <span>Show</span>
            <div className="filter-options">
              {[
                ['draft', 'Draft orders'],
                ['review', 'Human review'],
                ['confirmed', 'Confirmed orders'],
                ['cancelled', 'Rejected orders'],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`filter-option${filter === value ? ' active' : ''}`}
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </nav>
        </div>

        {notice && <p className="alert success">{notice}</p>}
        {error && <p className="alert error">{error}</p>}
        {loading ? (
          <div className="empty-state"><span className="spinner" />Loading orders…</div>
        ) : filter === 'review' && reviewCases.length ? (
          <div className="orders-list">
            {reviewCases.map((item) => (
              <article className="order-card review-card" key={item.message_id}>
                <header className="order-header">
                  <div><div className="order-id-row"><span className="order-number">{item.subject || '(no subject)'}</span><span className="status-pill draft">{item.status.replaceAll('_', ' ')}</span></div><p className="customer-email">From: {item.sender} · {item.category || 'unclassified'} · {item.email_date}</p></div>
                  {item.confidence != null && <div className="order-date">AI confidence<time>{Math.round(item.confidence * 100)}%</time></div>}
                </header>
                <section className="order-section"><div className="review-block"><h3>Original email</h3><p>{item.email_body || '(empty message)'}</p></div>
                  {item.rationale && <div className="review-block"><h3>AI reasoning</h3><p>{item.rationale}</p></div>}
                  {item.extraction && <ExtractedDetails extraction={item.extraction} />}
                  {item.inventory?.length > 0 && <InventoryDetails items={item.inventory} />}
                  {item.error && <p className="alert warning">{item.error}</p>}
                  <div className="review-block"><h3>{item.reply_body ? 'Reply draft' : 'Write a reply'}</h3><p className="recipient-line"><strong>To:</strong> {recipientFromSender(item.sender)}</p>{item.reply_subject && <p className="reply-subject-line"><strong>Subject:</strong> {item.reply_subject}</p>}<textarea className="reply-editor" aria-label={`Reply to ${item.sender}`} placeholder="Write a reply to this customer…" disabled={Boolean(item.sent_at)} value={replyEdits[item.message_id] ?? item.reply_body ?? ''} onChange={(event) => setReplyEdits((edits) => ({ ...edits, [item.message_id]: event.target.value }))} />{item.sent_at ? <p className="sent-indicator">Sent {new Date(item.sent_at).toLocaleString()}</p> : <div className="send-row"><p>Review the recipient and text. Sending emails the customer.</p><button className="button primary" disabled={pendingId === item.message_id || !(replyEdits[item.message_id] ?? item.reply_body ?? '').trim()} onClick={() => sendReply(item)}>{pendingId === item.message_id ? 'Sending…' : 'Send reply →'}</button></div>}</div>
                </section>
              </article>
            ))}
          </div>
        ) : orders.length ? (
          <div className="orders-list">
            {orders.map((order) => (
              <OrderCard key={order.id} order={order} pending={pendingId === order.id} onAction={takeAction} replyEdits={replyEdits} setReplyEdits={setReplyEdits} />
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <span className="empty-icon">✓</span>
            <h3>{filter === 'review' ? 'No review cases yet.' : filter === 'draft' ? 'You’re all caught up.' : 'No orders in this view.'}</h3>
            <p>{filter === 'review' ? 'Messages needing attention will appear after the workflow processes them.' : 'New order drafts will appear here after the email workflow processes them.'}</p>
          </div>
        )}
      </main>
      <footer className="page-footer"><span>GMAIL ORDER PROCESSOR</span><span>Human approval required · Replies sent on explicit action</span></footer>
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState(null);

  if (!session) {
    return <Login onLogin={(token, email) => setSession({ token, email })} />;
  }
  return (
    <Dashboard
      token={session.token}
      ownerEmail={session.email}
      onLogout={() => setSession(null)}
    />
  );
}
