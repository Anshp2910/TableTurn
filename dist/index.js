"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const app = (0, express_1.default)();
const port = process.env.PORT || 3000;
app.get("/health", (req, res) => {
    res.json({ status: "success", message: "API is healthy" });
});
app.get("/", (req, res) => {
    res.json({ status: "success", message: "TableTurn API" });
});
app.listen(port, () => {
    console.log(`TableTurn API running at http://localhost:${port}`);
});
exports.default = app;
//# sourceMappingURL=index.js.map