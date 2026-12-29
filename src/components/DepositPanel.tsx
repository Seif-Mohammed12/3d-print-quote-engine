import { toast } from "sonner";
import { formatEGP } from "@/lib/catalog-format";
import { restDue } from "../../shared/delivery.js";
import { whatsappLink } from "../../shared/assistant.js";
import { NON_REFUNDABLE, PAYMENT_CHOICES, depositMessage, paymentMethodInText, type OrderDeposit } from "../../shared/order-deposit.js";

type Delivery = { method?: string | null; cost?: number | null };

/** Before ordering: what is due now and what is due later. */
export function DepositNotice({ deposit, delivery }: { deposit: OrderDeposit; delivery: Delivery }) {
  return (
    <div className="space-y-2 border border-foreground p-4 text-sm">
      <p className="font-semibold text-foreground">
        {deposit.percent}% deposit: {formatEGP(deposit.amount)}
      </p>
      <p className="text-base font-bold text-ink">The deposit is {NON_REFUNDABLE}.</p>
      <p className="text-muted-foreground">
        You pay it by {PAYMENT_CHOICES} after placing the order. We confirm and print your order once it arrives.{" "}
        {restDue({ balance: deposit.balance, method: delivery.method, cost: delivery.cost, money: formatEGP })} No cash.
      </p>
    </div>
  );
}

type DepositStepsProps = { deposit: OrderDeposit; delivery: Delivery; orderCode: string; method: string; payTo?: string | null };

/** After ordering: how to pay the deposit and send the screenshot. */
export function DepositSteps({ deposit, delivery, orderCode, method, payTo }: DepositStepsProps) {
  const label = paymentMethodInText(method);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(payTo || "");
      toast.success("Copied");
    } catch {
      toast.error("Couldn't copy. Select the text and copy it instead.");
    }
  };

  return (
    <div className="space-y-4 border border-foreground p-6">
      <div>
        <h2 className="text-xl font-bold text-foreground">Pay {formatEGP(deposit.amount)} to confirm your order</h2>
        <p className="mt-2 text-base font-bold text-ink">
          The {deposit.percent}% deposit is {NON_REFUNDABLE}.
        </p>
      </div>
      <ol className="list-decimal space-y-3 pl-5 text-sm text-foreground">
        {payTo ? (
          <li>
            Send <strong>{formatEGP(deposit.amount)}</strong> by {label} to{" "}
            <strong className="select-all break-words">{payTo}</strong>{" "}
            <button type="button" onClick={copy} className="ml-1 underline underline-offset-4">
              Copy
            </button>
          </li>
        ) : (
          <li>Message us on WhatsApp and we'll send you the {label} details.</li>
        )}
        <li>
          Send us the payment screenshot on WhatsApp with your order number, <strong className="select-all">{orderCode}</strong>.
        </li>
        <li>We check the payment, confirm your order and start printing.</li>
      </ol>
      <a
        href={whatsappLink(depositMessage({ orderCode, amount: deposit.amount, method, hasDetails: Boolean(payTo) }))}
        target="_blank"
        rel="noopener noreferrer"
        className="btn-primary"
      >
        {payTo ? "Send on WhatsApp" : "Ask on WhatsApp"}
      </a>
      <p className="text-sm text-muted-foreground">
        {restDue({ balance: deposit.balance, method: delivery.method, cost: delivery.cost, money: formatEGP })} Orders without a deposit after 48 hours may be cancelled.
      </p>
    </div>
  );
}
