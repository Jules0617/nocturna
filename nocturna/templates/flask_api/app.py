"""
{{TITLE}} — API Flask générée par Nocturna 🌙
"""
from flask import Flask, jsonify, request

app = Flask(__name__)
DB: dict[int, dict] = {}
_next_id = 1


@app.get("/api/items")
def list_items():
    return jsonify(list(DB.values()))


@app.post("/api/items")
def create_item():
    global _next_id
    data = request.get_json(force=True)
    item = {"id": _next_id, **data}
    DB[_next_id] = item
    _next_id += 1
    return jsonify(item), 201


@app.get("/api/items/<int:item_id>")
def get_item(item_id: int):
    if item_id not in DB:
        return jsonify({"error": "not found"}), 404
    return jsonify(DB[item_id])


@app.delete("/api/items/<int:item_id>")
def delete_item(item_id: int):
    return (jsonify({"deleted": DB.pop(item_id)}), 200) if item_id in DB else \
           (jsonify({"error": "not found"}), 404)


@app.get("/health")
def health():
    return jsonify({"status": "ok", "app": "{{TITLE}}"})


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
