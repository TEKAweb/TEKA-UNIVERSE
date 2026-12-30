import { useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { AlertTriangle, ArrowLeft, Check, Home, RefreshCw, ShieldCheck } from "lucide-react";
import { useAuth } from "@/stores/auth";
import { useMotion } from "@/design-system/motion";
import { Button } from "@/components/ui/Button";
import { persianNumber } from "@/lib/money";

/**
 * Payment result pages (ZarinPal callback destination).
 *
 * The gateway redirects the browser here with a non-sensitive query string
 * (`payment`, `credits`, `ref`, `reason`) — the server never puts an authority
 * or an amount in the URL. The wallet is refreshed on mount so the new balance
 * is already visible when the user returns to Settings.
 */

const FAILURE_COPY: Record<string, { title: string; body: string }> = {
  canceled: {
    title: "پرداخت کامل نشد",
    body: "پرداخت از سمت شما لغو شد یا در درگاه بانکی تأیید نگردید. هیچ مبلغی از حساب شما کسر نشده است.",
  },
  failed: {
    title: "پرداخت تأیید نشد",
    body: "درگاه بانکی این پرداخت را تأیید نکرد. هیچ مبلغی کسر نشده است — می‌توانید با یک کارت دیگر دوباره تلاش کنید.",
  },
  unknown_payment: {
    title: "پرداخت پیدا نشد",
    body: "این لینک به یک پرداخت معتبر اشاره نمی‌کند. اگر مبلغی از حساب شما کم شده است، پشتیبانی با کد پیگیری بانک شما آن را بررسی می‌کند.",
  },
  missing_authority: {
    title: "اطلاعات پرداخت ناقص است",
    body: "درگاه بانکی مرجع تراکنش را نفرستاد. لطفاً از صفحه اعتبار، دوباره اقدام کنید.",
  },
};

export function PaymentSuccessPage() {
  const motionKit = useMotion();
  const refresh = useAuth((s) => s.refresh);
  const [params] = useSearchParams();
  const credits = Number(params.get("credits") ?? 0);
  const ref = params.get("ref");

  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <PaymentShell>
      <motion.div
        initial={motionKit.still ? false : { scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={motionKit.spring}
        className="relative mx-auto grid size-20 place-items-center rounded-full border border-success/40 bg-success/10 shadow-[0_0_60px_-12px_rgb(var(--tk-success)/0.7)]"
      >
        <Check className="size-9 text-success" strokeWidth={2.5} />
      </motion.div>

      <h1 className="mt-6 font-display text-2xl font-semibold">پرداخت با موفقیت انجام شد</h1>
      <p className="mt-2 max-w-md text-sm leading-7 text-ink-muted">
        پرداخت با موفقیت انجام شد و اعتبار به حساب شما اضافه گردید.
        {credits > 0 ? <> {persianNumber(credits)} اعتبار هم‌اکنون در دسترس است.</> : null}
      </p>

      {ref ? (
        <p className="mt-4 rounded-lg border border-line bg-surface-2/60 px-3 py-2 text-2xs text-ink-muted">
          کد پیگیری زرین‌پال: <span className="font-mono text-ink">{ref}</span>
        </p>
      ) : null}

      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Link to="/settings">
          <Button variant="primary" icon={<RefreshCw className="size-3.5" />}>مشاهده اعتبار</Button>
        </Link>
        <Link to="/app">
          <Button variant="outline" icon={<Home className="size-3.5" />}>رفتن به داشبورد</Button>
        </Link>
      </div>

      <p className="mt-6 flex items-center justify-center gap-1.5 text-2xs text-ink-muted">
        <ShieldCheck className="size-3.5 text-success" /> پرداخت امن از طریق زرین‌پال
      </p>
    </PaymentShell>
  );
}

export function PaymentFailedPage() {
  const motionKit = useMotion();
  const [params] = useSearchParams();
  const reason = params.get("reason") ?? "failed";
  const copy = FAILURE_COPY[reason] ?? FAILURE_COPY.failed!;

  return (
    <PaymentShell>
      <motion.div
        initial={motionKit.still ? false : { scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={motionKit.spring}
        className="mx-auto grid size-20 place-items-center rounded-full border border-warning/40 bg-warning/10"
      >
        <AlertTriangle className="size-9 text-warning" strokeWidth={2} />
      </motion.div>

      <h1 className="mt-6 font-display text-2xl font-semibold">{copy.title}</h1>
      <p className="mt-2 max-w-md text-sm leading-7 text-ink-muted">{copy.body}</p>

      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Link to="/settings">
          <Button variant="primary" icon={<RefreshCw className="size-3.5" />}>تلاش دوباره</Button>
        </Link>
        <Link to="/app">
          <Button variant="outline" icon={<ArrowLeft className="size-3.5 rtl:rotate-180" />}>بازگشت به داشبورد</Button>
        </Link>
      </div>

      <p className="mt-6 text-2xs leading-6 text-ink-muted">
        اگر مبلغی از حساب شما کسر شده و اعتبار اضافه نشده است، با کد پیگیری بانکی خود از طریق پشتیبانی تماس بگیرید.
      </p>
    </PaymentShell>
  );
}

function PaymentShell({ children }: { children: React.ReactNode }) {
  const motionKit = useMotion();
  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden bg-bg px-6 py-14">
      {/* quiet aurora — the same light language as the auth screen */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 start-1/4 size-[34rem] rounded-full bg-violet/15 blur-[140px]" />
        <div className="absolute -bottom-40 end-1/4 size-[30rem] rounded-full bg-cyber/10 blur-[130px]" />
      </div>
      <motion.div
        dir="rtl"
        initial={motionKit.still ? false : { opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="relative w-full max-w-lg rounded-2xl border border-line tk-lux-glass p-8 text-center font-fa sm:p-10"
      >
        {children}
      </motion.div>
    </div>
  );
}
