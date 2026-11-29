# Agentic Order Processor

Gmail Order Processor turns incoming furniture order emails into structured, reviewable work. It uses AI to classify messages and extract order details, checks requested products against a SQLite catalog, and prepares draft orders and customer replies for an owner to review.

The project demonstrates an AI workflow with clear boundaries: the model interprets email, while application code validates the extracted data, matches products, checks stock, prevents duplicate orders, and waits for an explicit owner action before changing inventory or sending a customer message.

## How it works

1. The workflow reads messages from Gmail or a local sample file.
2. An AI classifier labels each message. New-order emails continue to extraction; other categories follow their own review path.
3. For a new order, an extraction agent identifies products, quantities, delivery address, and requested delivery date.
4. The inventory check matches requested products to the local catalog and checks stock.
5. The workflow saves draft orders or human review cases in SQLite. The owner inspects them in the dashboard.
6. For a draft order, the owner can edit the customer message. Approving the order sends that message and rechecks and deducts stock. Rejecting the order sends the message and cancels the draft. Human review replies are edited and sent with their **Send reply** action.

AI-generated text is editable. Processing emails never sends a message by itself.

## Possible processing outcomes

- **Draft order:** The email clearly places an order, required details are present, products match the catalog, and stock is sufficient. The order and its line items are saved for review.
- **Needs customer information:** The email appears to place an order but lacks details such as a quantity or delivery address. The case and a suggested clarification reply are saved for review.
- **Human review:** The email is ambiguous, asks about a product, requests a cancellation, or needs a person to check a product match, variant, or inventory result. The case includes the original email and available AI analysis.
- **Ignored:** The email is unrelated to orders or products. It is not saved to the database.
- **Duplicate order:** The same Gmail message already has an order, so it is not processed into a second order.
- **Processing error:** A workflow step fails. When possible, the error is saved as a human review case.

The sample file contains 12 fictional emails: 2 unrelated messages, 5 review cases, 2 orders missing information, and 3 complete draft-order candidates. AI classification can vary, so these are example scenarios rather than guaranteed counts on every run.

## Set up

Requirements: Python 3.11 or later, Node.js with npm, and an OpenAI API key. Gmail access is only needed to process a real inbox or send email.

From the project root, create a virtual environment and install the Python package:

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -e .
```

Create a `.env` file in the project root with your settings:

```dotenv
OPENAI_API_KEY=your-openai-api-key
DASHBOARD_OWNER_EMAIL=you@example.com
DASHBOARD_OWNER_PASSWORD=use-a-password-at-least-12-characters-long
DASHBOARD_SECRET_KEY=paste-a-generated-secret-here
```

Generate a dashboard secret with:

```bash
openssl rand -hex 32
```

Copy the output into `DASHBOARD_SECRET_KEY`. Keep `.env` and credentials out of version control.

### Connect Gmail for live inbox processing

1. In Google Cloud, enable the Gmail API and create a Desktop OAuth client.
2. Configure the consent screen with the `gmail.readonly` and `gmail.send` scopes.
3. Save the downloaded OAuth client file as `credentials.json` in the project root.
4. The first Gmail access opens a browser for authorization and stores a local `token.json`. If authorization is revoked or expires, the app prompts for authorization again.

The app reads the inbox during processing. It only sends customer email after an owner explicitly chooses an order action or clicks **Send reply** in Human review.

## Run with sample data

Seed the local demo catalog. This creates `data/products.sqlite3` and adds fictional products; running it again inserts only products that are missing.

```bash
.venv/bin/python -m gmail_order_processor.inventory_cli seed
.venv/bin/python -m gmail_order_processor.inventory_cli list
```

Process the 12 sample emails with AI. This makes OpenAI API calls and writes the resulting orders and review cases to the database:

```bash
.venv/bin/python -m gmail_order_processor.workflow_cli \
  --sample-file samples/sample_emails.json \
  --limit 12
```

The workflow prints one JSON result per email. The dashboard provides the readable review interface for the same saved data.

To start with a completely fresh local database, stop the API and remove the database file before seeding again:

```bash
rm data/products.sqlite3
.venv/bin/python -m gmail_order_processor.inventory_cli seed
```

Deleting this file removes the catalog, orders, and review cases stored in it. If `PRODUCT_DB_PATH` is set in `.env`, use that database path instead.

## Run with Gmail

After Gmail OAuth is configured, process up to 20 inbox messages with AI:

```bash
.venv/bin/python -m gmail_order_processor.workflow_cli --limit 20
```

Change the limit to process a different maximum number of messages. Already-created orders are protected from duplication by the Gmail message ID.

## Start the dashboard

Start the API from the project root:

```bash
.venv/bin/python -m uvicorn gmail_order_processor.dashboard_api:app \
  --reload --host 127.0.0.1 --port 8000
```

In another terminal, start the React dashboard:

```bash
cd frontend
npm install
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173) and sign in with `DASHBOARD_OWNER_EMAIL` and `DASHBOARD_OWNER_PASSWORD`.

In **Draft orders**, review the order and edit its customer message. **Approve order** sends that message, rechecks stock, and deducts the ordered quantity. **Reject** sends the edited message and cancels the draft. In **Human review**, inspect the email and AI analysis, edit the suggested reply, and click **Send reply** when ready.

## Data and implementation

The default SQLite database is `data/products.sqlite3`:

- `products` stores the demo catalog and stock counts.
- `orders` stores draft, confirmed, and cancelled orders, including the message sent to the customer when applicable.
- `order_items` stores each order's products, quantities, and price snapshots.
- `review_cases` stores emails routed to the human review queue, their AI results, and reply drafts.

The application uses Python, the OpenAI Agents SDK, FastAPI, SQLite, the Gmail API, React, and Vite. Structured AI outputs are validated before application code uses them. The order workflow and inventory rules remain deterministic, and approving an order rechecks stock before deducting it.

The optional inventory MCP server can be opened in MCP Inspector:

```bash
.venv/bin/mcp dev gmail_order_processor/inventory_mcp_server.py
```

## Product demo

https://github.com/user-attachments/assets/4ddb7dfa-f348-4cb0-8710-83635ef67b71
