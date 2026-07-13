# Real-Time Virtual Assistance for E-Commerce

## Project Synopsis

AssistMart is a local e-commerce web application with a real-time virtual shopping assistant. The project demonstrates how an online store can help customers search products, receive recommendations, manage a cart, place orders, and track order status through a conversational interface.

## Objectives

- Build a working e-commerce catalog with product search, filters, sorting, and cart management.
- Provide a virtual assistant that responds to shopping queries in real time.
- Use Server-Sent Events to stream assistant replies and live order activity.
- Implement checkout and local order tracking without external paid services.
- Keep the project easy to run for internship evaluation.

## Technology Stack

- Frontend: HTML5, CSS3, vanilla JavaScript
- Backend: Python 3 standard library HTTP server
- Data storage: JSON files
- Real-time communication: Server-Sent Events
- Testing: Python unittest

## System Modules

1. Product Catalog: Loads products from `data/products.json`, supports category filters, search, sorting, stock, ratings, and deal badges.
2. Virtual Assistant: Parses customer messages and returns product recommendations, cart actions, checkout guidance, and order tracking replies.
3. Cart and Checkout: Stores cart data in browser local storage, calculates totals, and creates local order IDs.
4. Real-Time Events: Streams server connection status, assistant tokens, heartbeat events, and order-created updates.
5. Order Tracking: Looks up generated order IDs through the `/api/orders/{orderId}` endpoint.

## Main API Endpoints

- `GET /api/health` checks server status.
- `GET /api/products` returns the product catalog.
- `POST /api/assistant/stream` streams assistant responses.
- `POST /api/orders` creates a local order.
- `GET /api/orders/{orderId}` tracks an order.
- `GET /api/events` streams live server activity.

## How To Run

```bash
python server.py
```

Open `http://localhost:8000` in the browser.

On Windows, double-click `run-local.bat` from the project folder.

## Testing

```bash
python -m unittest discover -s tests
```

## Future Scope

- Add user login and saved order history.
- Connect to a real product database.
- Integrate a payment gateway sandbox.
- Add multilingual voice assistance.
- Use a production AI model for natural-language understanding.
