# AssistMart - Real-Time Virtual Assistance for E-Commerce

AssistMart is a summer internship project submission built as a local web application. It combines an e-commerce catalog, shopping cart, checkout flow, order tracking, real-time server events, and a virtual shopping assistant with text and browser voice support.

## Features

- Real-time assistant replies streamed from the Python server
- Product catalog with search, category filters, sorting, stock, ratings, and deals
- Cart management with quantity updates and local persistence
- Checkout flow with order ID generation and visible order status lookup
- Live server events for connection health and order activity
- Browser voice input and speech output when supported
- No external package installation required

## Tech Stack

- Python 3 standard library local server
- HTML, CSS, and vanilla JavaScript frontend
- JSON product and order storage
- Server-Sent Events for real-time updates

## Project Structure

```text
virtual-commerce-assistant/
  data/products.json          Product catalog data
  docs/PROJECT_REPORT.md      Internship-ready project synopsis
  public/index.html           App layout
  public/styles.css           Responsive UI styling
  public/app.js               Frontend logic
  tests/test_assistant.py     Smoke tests
  server.py                   Local Python server and APIs
  run-local.bat               Windows launcher
```

## Run Locally

```bash
cd virtual-commerce-assistant
python server.py
```

Open:

```text
http://localhost:8000
```

If port `8000` is busy:

```bash
python server.py --port 8080
```

## Run Tests

```bash
python -m unittest discover -s tests
```

## Assistant Examples

- `show me wireless headphones`
- `add headphones to cart`
- `what is my cart total`
- `show deals under 1500`
- `checkout`
- `track SVA-20260709-AB12CD`

## Push To GitHub

After creating a new GitHub repository, run these commands from this folder:

```bash
git init
git add .
git commit -m "Add real-time virtual assistant e-commerce project"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/virtual-commerce-assistant.git
git push -u origin main
```

If GitHub CLI is installed and logged in:

```bash
gh repo create virtual-commerce-assistant --public --source . --remote origin --push
```
