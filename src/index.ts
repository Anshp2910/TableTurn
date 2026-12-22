import express, { Request, Response } from "express";

const app = express();
const port = process.env.PORT || 3000;

app.get("/health", (req: Request, res: Response) => {
  res.json({ status: "success", message: "API is healthy" });
});

app.get("/", (req: Request, res: Response) => {
  res.json({ status: "success", message: "TableTurn API" });
});

app.listen(port, () => {
  console.log(`TableTurn API running at http://localhost:${port}`);
});

export default app;