import { Route, Switch } from "wouter";
import Index from "./pages/index";
import InvoicesPage from "./pages/invoices";
import InvoiceBuilderPage from "./pages/invoice-builder";
import InvoiceDetailPage from "./pages/invoice-detail";
import CustomersPage from "./pages/customers";
import PurchaseOrdersPage from "./pages/purchase-orders";
import PoBuilderPage from "./pages/po-builder";
import SuppliersPage from "./pages/suppliers";
import AgentsPage from "./pages/agents";
import BankAccountsPage from "./pages/bank-accounts";
import MasterLedgerPage from "./pages/master-ledger";
import ReceiptsPage from "./pages/receipts";
import CashFlowPage from "./pages/cash-flow";
import RefundCenterPage from "./pages/refund-center";
import BackupsPage from "./pages/backups";
import { Provider } from "./components/provider";
import { AgentFeedback } from "@runablehq/website-runtime";

function App() {
  return (
    <Provider>
      <Switch>
        <Route path="/" component={Index} />
        <Route path="/invoices" component={InvoicesPage} />
        <Route path="/invoices/new" component={InvoiceBuilderPage} />
        <Route path="/invoices/:id/edit" component={InvoiceBuilderPage} />
        <Route path="/invoices/:id" component={InvoiceDetailPage} />
        <Route path="/master-ledger" component={MasterLedgerPage} />
        <Route path="/receipts" component={ReceiptsPage} />
        <Route path="/cash-flow" component={CashFlowPage} />
        <Route path="/refunds" component={RefundCenterPage} />
        <Route path="/purchase-orders" component={PurchaseOrdersPage} />
        <Route path="/purchase-orders/new" component={PoBuilderPage} />
        <Route path="/purchase-orders/:id/edit" component={PoBuilderPage} />
        <Route path="/suppliers" component={SuppliersPage} />
        <Route path="/agents" component={AgentsPage} />
        <Route path="/customers" component={CustomersPage} />
        <Route path="/bank-accounts" component={BankAccountsPage} />
        <Route path="/backups" component={BackupsPage} />
      </Switch>
      {/* Do not remove — off by default, activated by parent iframe via postMessage */}
      {import.meta.env.DEV && <AgentFeedback />}
    </Provider>
  );
}

export default App;
