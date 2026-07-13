import unittest

from server import build_assistant_response, load_products, summarize_cart


class AssistantSmokeTests(unittest.TestCase):
    def test_products_are_available(self):
        products = load_products()

        self.assertGreaterEqual(len(products), 8)
        self.assertTrue(all("name" in product for product in products))

    def test_assistant_can_recommend_products(self):
        response = build_assistant_response("show me wireless headphones", [])

        self.assertIn("products", response)
        self.assertGreaterEqual(len(response["products"]), 1)
        self.assertIn("headphones", response["products"][0]["name"].lower())

    def test_assistant_can_add_product_to_cart(self):
        response = build_assistant_response("add smart speaker to cart", [])

        self.assertEqual(response["actions"][0]["type"], "add_to_cart")
        self.assertEqual(response["actions"][0]["productId"], "p-smart-speaker")

    def test_cart_summary_calculates_total(self):
        summary, total = summarize_cart([{"productId": "p-bottle", "quantity": 2}])

        self.assertIn("Hydra Steel Bottle", summary)
        self.assertEqual(total, 1398)


if __name__ == "__main__":
    unittest.main()
