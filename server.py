from __future__ import annotations

import argparse
import json
import mimetypes
import queue
import re
import threading
import time
import uuid
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse


BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
DATA_DIR = BASE_DIR / "data"
PRODUCTS_FILE = DATA_DIR / "products.json"
ORDERS_FILE = DATA_DIR / "orders.json"

mimetypes.add_type("image/svg+xml", ".svg")


class EventBroker:
    def __init__(self) -> None:
        self._clients: set[queue.Queue[dict]] = set()
        self._lock = threading.Lock()

    def register(self) -> queue.Queue[dict]:
        client_queue: queue.Queue[dict] = queue.Queue()
        with self._lock:
            self._clients.add(client_queue)
        return client_queue

    def unregister(self, client_queue: queue.Queue[dict]) -> None:
        with self._lock:
            self._clients.discard(client_queue)

    def broadcast(self, event: str, data: dict) -> None:
        with self._lock:
            clients = list(self._clients)
        for client_queue in clients:
            client_queue.put({"event": event, "data": data})


BROKER = EventBroker()


def read_json(path: Path, fallback):
    if not path.exists():
        return fallback
    with path.open("r", encoding="utf-8") as file:
        return json.load(file)


def write_json(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = path.with_suffix(path.suffix + ".tmp")
    with temporary_path.open("w", encoding="utf-8") as file:
        json.dump(payload, file, indent=2)
    temporary_path.replace(path)


def load_products() -> list[dict]:
    return read_json(PRODUCTS_FILE, [])


def product_map() -> dict[str, dict]:
    return {product["id"]: product for product in load_products()}


def money(value: float) -> str:
    return f"INR {value:,.0f}"


def tokenize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


def score_product(product: dict, query: str) -> int:
    tokens = tokenize(query)
    if not tokens:
        return 0
    haystack = " ".join(
        [
            product["name"],
            product["category"],
            product["description"],
            " ".join(product.get("tags", [])),
        ]
    ).lower()
    score = 0
    for token in tokens:
        if token in product["name"].lower():
            score += 5
        if token == product["category"].lower():
            score += 4
        if token in product.get("tags", []):
            score += 3
        if token in haystack:
            score += 1
    return score


def find_matching_products(query: str, limit: int = 4) -> list[dict]:
    products = load_products()
    scored = [(score_product(product, query), product) for product in products]
    matches = [product for score, product in sorted(scored, key=lambda item: (-item[0], -item[1]["rating"])) if score > 0]
    if matches:
        return matches[:limit]

    categories = {product["category"].lower() for product in products}
    query_lower = query.lower()
    category_matches = [product for product in products if product["category"].lower() in query_lower and product["category"].lower() in categories]
    if category_matches:
        return sorted(category_matches, key=lambda product: -product["rating"])[:limit]

    return sorted(products, key=lambda product: (-product["rating"], product["price"]))[:limit]


def find_product_from_text(text: str) -> dict | None:
    matches = find_matching_products(text, limit=1)
    if not matches:
        return None
    return matches[0]


def summarize_cart(cart_items: list[dict]) -> tuple[str, float]:
    products = product_map()
    summary_parts = []
    total = 0.0

    for item in cart_items:
        product_id = item.get("productId") or item.get("id")
        quantity = max(1, int(item.get("quantity", 1)))
        product = products.get(product_id)
        if not product:
            continue
        line_total = product["price"] * quantity
        total += line_total
        summary_parts.append(f"{quantity} x {product['name']}")

    if not summary_parts:
        return "Your cart is empty.", 0.0

    return f"Your cart has {', '.join(summary_parts)}. Estimated total is {money(total)}.", total


def find_order(order_id: str) -> dict | None:
    orders = read_json(ORDERS_FILE, [])
    wanted = order_id.upper()
    return next((order for order in orders if order["id"].upper() == wanted), None)


def build_assistant_response(message: str, cart_items: list[dict]) -> dict:
    normalized = message.strip().lower()
    products = load_products()
    cart_summary, cart_total = summarize_cart(cart_items)

    if not normalized:
        return {
            "reply": "Tell me what you want to shop for, compare, add, remove, or track.",
            "products": [],
            "actions": [],
            "suggestions": ["Show best sellers", "Find study desk items", "Show deals under 1500"],
        }

    order_match = re.search(r"sva-[0-9]{8}-[a-z0-9]{6}", normalized, flags=re.IGNORECASE)
    if order_match:
        order = find_order(order_match.group(0))
        if order:
            reply = f"Order {order['id']} is {order['status']}. Delivery estimate is {order['eta']}."
        else:
            reply = "I could not find that order ID on this local server. Please check the ID and try again."
        return {"reply": reply, "products": [], "actions": [], "suggestions": ["Show my cart total", "Show best sellers"]}

    if any(word in normalized for word in ["hello", "hi", "hey"]):
        return {
            "reply": "Hi, I am ready to help you shop. You can ask for products, deals, cart totals, checkout, or order tracking.",
            "products": sorted(products, key=lambda product: -product["rating"])[:3],
            "actions": [],
            "suggestions": ["Show wireless products", "Show budget items", "Add smart speaker to cart"],
        }

    if any(word in normalized for word in ["remove", "delete"]):
        product = find_product_from_text(normalized)
        if product:
            return {
                "reply": f"I removed {product['name']} from your cart.",
                "products": [],
                "actions": [{"type": "remove_from_cart", "productId": product["id"]}],
                "suggestions": ["Show my cart total", "Checkout"],
            }
        return {"reply": "Tell me which product to remove from the cart.", "products": [], "actions": [], "suggestions": ["Remove headphones"]}

    if any(word in normalized for word in ["add", "put", "include"]):
        product = find_product_from_text(normalized)
        if product:
            return {
                "reply": f"Added {product['name']} to your cart. Current price is {money(product['price'])}.",
                "products": [product],
                "actions": [{"type": "add_to_cart", "productId": product["id"], "quantity": 1}],
                "suggestions": ["Show my cart total", "Checkout", "Find matching accessories"],
            }
        return {"reply": "I could not match that product. Try a product name or category.", "products": [], "actions": [], "suggestions": ["Add smart speaker to cart"]}

    if any(word in normalized for word in ["checkout", "buy now", "place order", "payment"]):
        reply = "Your cart is ready for checkout." if cart_total else "Your cart is empty, so add a product before checkout."
        return {
            "reply": reply,
            "products": [],
            "actions": [{"type": "focus_checkout"}] if cart_total else [],
            "suggestions": ["Show best sellers", "Add headphones to cart"],
        }

    if "cart" in normalized or "total" in normalized:
        return {
            "reply": cart_summary,
            "products": [],
            "actions": [],
            "suggestions": ["Checkout", "Show deals under 1500", "Find home products"],
        }

    if any(word in normalized for word in ["deal", "discount", "budget", "cheap", "under"]):
        budget_match = re.search(r"under\s+([0-9]+)", normalized)
        budget = int(budget_match.group(1)) if budget_match else 1500
        deal_products = [product for product in products if product["price"] <= budget or product["badge"].lower() in {"deal", "budget", "value"}]
        deal_products = sorted(deal_products, key=lambda product: (product["price"], -product["rating"]))[:4]
        return {
            "reply": f"Here are strong value picks around {money(budget)}.",
            "products": deal_products,
            "actions": [],
            "suggestions": ["Add desk organizer to cart", "Show fitness products", "Show electronics"],
        }

    if any(word in normalized for word in ["recommend", "suggest", "find", "search", "show", "need", "want", "looking"]):
        matches = find_matching_products(normalized, limit=4)
        names = ", ".join(product["name"] for product in matches[:3])
        return {
            "reply": f"I found these matching products: {names}.",
            "products": matches,
            "actions": [{"type": "highlight_products", "productIds": [product["id"] for product in matches]}],
            "suggestions": ["Add the first one to cart", "Show my cart total", "Show deals under 1500"],
        }

    recommended = sorted(products, key=lambda product: (-product["rating"], product["price"]))[:4]
    return {
        "reply": "I can help with product search, recommendations, cart updates, checkout, and order tracking. These are popular picks right now.",
        "products": recommended,
        "actions": [],
        "suggestions": ["Show best sellers", "Find study products", "Add smart speaker to cart"],
    }


class AssistMartHandler(BaseHTTPRequestHandler):
    server_version = "AssistMartLocal/1.0"

    def log_message(self, format: str, *args) -> None:
        timestamp = datetime.now().strftime("%H:%M:%S")
        print(f"[{timestamp}] {self.address_string()} - {format % args}")

    def end_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == "/api/health":
            self.respond_json({"ok": True, "time": datetime.now().isoformat(timespec="seconds")})
        elif parsed.path == "/api/products":
            self.handle_products(parsed.query)
        elif parsed.path.startswith("/api/orders/"):
            self.handle_order_lookup(parsed.path)
        elif parsed.path == "/api/events":
            self.handle_events()
        else:
            self.serve_static(parsed.path)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == "/api/assistant/stream":
            self.handle_assistant_stream()
        elif parsed.path == "/api/orders":
            self.handle_create_order()
        else:
            self.respond_json({"error": "Endpoint not found"}, status=404)

    def read_body_json(self) -> dict:
        length = int(self.headers.get("Content-Length", 0))
        if length == 0:
            return {}
        raw_body = self.rfile.read(length)
        try:
            return json.loads(raw_body.decode("utf-8"))
        except json.JSONDecodeError:
            return {}

    def respond_json(self, payload: dict | list, status: int = 200) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_sse(self, event: str, payload: dict) -> None:
        message = f"event: {event}\ndata: {json.dumps(payload)}\n\n".encode("utf-8")
        self.wfile.write(message)
        self.wfile.flush()

    def handle_products(self, query: str) -> None:
        params = parse_qs(query)
        search = params.get("search", [""])[0].strip().lower()
        category = params.get("category", ["all"])[0].strip().lower()
        products = load_products()

        if category != "all":
            products = [product for product in products if product["category"].lower() == category]
        if search:
            products = [product for product in products if score_product(product, search) > 0]

        self.respond_json({"products": products, "count": len(products)})

    def handle_order_lookup(self, path: str) -> None:
        order_id = unquote(path.rsplit("/", 1)[-1])
        order = find_order(order_id)
        if not order:
            self.respond_json({"error": "Order not found"}, status=404)
            return
        self.respond_json({"order": order})

    def handle_events(self) -> None:
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "keep-alive")
        self.end_headers()

        client_queue = BROKER.register()
        self.send_sse("connected", {"message": "Live assistant server connected"})
        try:
            while True:
                try:
                    event = client_queue.get(timeout=15)
                    self.send_sse(event["event"], event["data"])
                except queue.Empty:
                    self.send_sse("heartbeat", {"time": datetime.now().isoformat(timespec="seconds")})
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            pass
        finally:
            BROKER.unregister(client_queue)

    def handle_assistant_stream(self) -> None:
        payload = self.read_body_json()
        response = build_assistant_response(payload.get("message", ""), payload.get("cart", []))

        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()

        words = re.findall(r"\S+\s*", response["reply"])
        for index in range(0, len(words), 3):
            self.send_sse("token", {"text": "".join(words[index:index + 3])})
            time.sleep(0.045)

        result_payload = {
            "products": response["products"],
            "actions": response["actions"],
            "suggestions": response["suggestions"],
        }
        self.send_sse("result", result_payload)
        self.send_sse("done", {"ok": True})

    def handle_create_order(self) -> None:
        payload = self.read_body_json()
        customer = payload.get("customer", {})
        items = payload.get("items", [])
        products = product_map()
        order_items = []
        subtotal = 0

        for item in items:
            product_id = item.get("productId")
            product = products.get(product_id)
            if not product:
                continue
            quantity = max(1, int(item.get("quantity", 1)))
            line_total = product["price"] * quantity
            subtotal += line_total
            order_items.append(
                {
                    "productId": product_id,
                    "name": product["name"],
                    "quantity": quantity,
                    "unitPrice": product["price"],
                    "lineTotal": line_total,
                }
            )

        if not order_items:
            self.respond_json({"error": "Cart is empty"}, status=400)
            return

        delivery_fee = 0 if subtotal >= 2500 else 99
        order = {
            "id": f"SVA-{datetime.now().strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}",
            "createdAt": datetime.now().isoformat(timespec="seconds"),
            "status": "Placed",
            "eta": (datetime.now() + timedelta(days=3)).strftime("%d %b %Y"),
            "customer": {
                "name": customer.get("name", "Guest"),
                "email": customer.get("email", ""),
                "address": customer.get("address", ""),
            },
            "items": order_items,
            "subtotal": subtotal,
            "deliveryFee": delivery_fee,
            "total": subtotal + delivery_fee,
        }

        orders = read_json(ORDERS_FILE, [])
        orders.insert(0, order)
        write_json(ORDERS_FILE, orders)

        BROKER.broadcast(
            "order-created",
            {
                "id": order["id"],
                "total": order["total"],
                "status": order["status"],
                "message": f"Order {order['id']} placed for {money(order['total'])}",
            },
        )
        self.respond_json({"order": order}, status=201)

    def serve_static(self, request_path: str) -> None:
        relative_path = "index.html" if request_path in {"", "/"} else request_path.lstrip("/")
        static_path = (PUBLIC_DIR / unquote(relative_path)).resolve()

        try:
            static_path.relative_to(PUBLIC_DIR.resolve())
        except ValueError:
            self.respond_json({"error": "Invalid path"}, status=403)
            return

        if static_path.is_dir():
            static_path = static_path / "index.html"
        if not static_path.exists():
            self.respond_json({"error": "File not found"}, status=404)
            return

        body = static_path.read_bytes()
        content_type = mimetypes.guess_type(static_path.name)[0] or "application/octet-stream"
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def run(port: int) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer(("localhost", port), AssistMartHandler)
    print(f"AssistMart running on http://localhost:{port}")
    print("Press Ctrl+C to stop the local server.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping AssistMart.")
    finally:
        server.server_close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Run the AssistMart local server.")
    parser.add_argument("--port", type=int, default=8000, help="Local port to serve the app on.")
    args = parser.parse_args()
    run(args.port)
