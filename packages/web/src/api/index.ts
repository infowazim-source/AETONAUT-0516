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
import { cashbook } from "./routes/cashbook";
import { refunds } from "./routes/refunds";
import { backupsRoute } from "./routes/backups";
import { bspStock } from "./routes/bsp-stock";
import { duePayments } from "./routes/due-payments";
import { cheques } from "./routes/cheques";
import { bspCheck } from "./routes/bsp-check";
import { ticketRecord } from "./routes/ticket-record";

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
  .route('/segments', segments)
  .route('/cashbook', cashbook)
  .route('/refunds', refunds)
  .route('/backups', backupsRoute)
  .route('/bsp-stock', bspStock)
  .route('/due-payments', duePayments)
  .route('/cheques', cheques)
  .route('/bsp-check', bspCheck)
  .route('/ticket-record', ticketRecord);

export type AppType = typeof app;
export default app;
