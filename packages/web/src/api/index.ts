import { Hono } from 'hono';
import { cors } from "hono/cors"
import { customers } from "./routes/customers";
import { purchaseOrders } from "./routes/purchase-orders";
import { invoices } from "./routes/invoices";
import { bankAccounts } from "./routes/bank-accounts";
import { ledger } from "./routes/ledger";
import { receipts } from "./routes/receipts";
import { suppliers } from "./routes/suppliers";
import { agents } from "./routes/agents";
import { segments } from "./routes/segments";

const app = new Hono()
  .basePath('api')
  .use(cors({ origin: (origin) => origin ?? "*", credentials: true, exposeHeaders: ["set-auth-token"] }))
  .get('/ping', (c) => c.json({ message: `Pong! ${Date.now()}` }, 200))
  .get('/health', (c) => c.json({ status: 'ok' }, 200))
  .route('/customers', customers)
  .route('/purchase-orders', purchaseOrders)
  .route('/invoices', invoices)
  .route('/bank-accounts', bankAccounts)
  .route('/ledger', ledger)
  .route('/receipts', receipts)
  .route('/suppliers', suppliers)
  .route('/agents', agents)
  .route('/segments', segments);

export type AppType = typeof app;
export default app;
