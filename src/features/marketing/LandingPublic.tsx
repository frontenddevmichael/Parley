import { Link } from "react-router-dom";
import { Logo } from "@/components/ui/Logo";
import { BlurFade, Reveal, Stagger } from "@/components/motion/Reveal";
import { useTheme } from "@/lib/theme";
import {
  ArrowRight,
  Browser,
  ChartLineUp,
  Check,
  FileUp,
  Inbox,
  Instagram,
  ListChecks,
  MessageCircle,
  Moon,
  Search,
  Sun,
} from "@/components/icons";

const inkButton =
  "inline-flex h-11 items-center justify-center gap-2 rounded-[var(--r-md)] bg-[var(--ink)] px-5 text-[15px] font-medium text-[var(--ink-text)] transition-opacity duration-150 hover:opacity-90";
const quietButton =
  "inline-flex h-11 items-center justify-center gap-2 rounded-[var(--r-md)] bg-[var(--bg-surface-2)] px-5 text-[15px] font-medium text-[var(--text-1)] transition-colors duration-150 hover:bg-[var(--bg-sunken)]";

const steps = [
  {
    number: "01",
    title: "Add what you know",
    body: "Paste your prices and policies, upload a PDF or a price list photo, or point Parley at your website. It also asks you a short interview, one question at a time.",
  },
  {
    number: "02",
    title: "Review the facts",
    body: "Parley breaks every source into single facts. You confirm, edit, or reject each one in the review deck. Only confirmed facts are used in answers.",
  },
  {
    number: "03",
    title: "Go live",
    body: "Put the chat widget on your site and connect WhatsApp or Instagram. When Parley is unsure, it asks you once and remembers your answer.",
  },
];

const features = [
  {
    icon: MessageCircle,
    title: "Answers from your facts only",
    body: "Every answer cites the confirmed fact behind it. No made-up prices, no invented delivery times, no guessing.",
  },
  {
    icon: Inbox,
    title: "Handoff when it is unsure",
    body: "The bot asks for name and contact, tells the customer someone will follow up, and alerts you. Take over any chat and hand it back.",
  },
  {
    icon: Search,
    title: "Learns from missed questions",
    body: "Each unanswered question lands in one list. Answer it once and the next customer gets the right reply.",
  },
  {
    icon: FileUp,
    title: "Reads your files and website",
    body: "PDF, DOCX, text files, pasted text, website pages, and photos of price lists all become facts for your review.",
  },
  {
    icon: ListChecks,
    title: "Catalog and payment links",
    body: "Add your products, take orders in the inbox, and send Paystack payment links. Leads export to CSV or Google Sheets.",
  },
  {
    icon: ChartLineUp,
    title: "See what customers ask",
    body: "Overview and Insights show top questions, resolution rate, and conversations over time, with a weekly digest.",
  },
];

const channels = [
  { icon: Browser, name: "Website widget", body: "One script tag. Colours and greeting match your brand." },
  { icon: MessageCircle, name: "WhatsApp", body: "Answer customer chats and voice notes in the 24-hour window." },
  { icon: Instagram, name: "Instagram DMs", body: "Reply to direct messages from the same inbox." },
];

/**
 * Landing page content. The public route renders this without Clerk or Convex,
 * so signed-out visitors load only this chunk.
 */
export function LandingPublic() {
  const { resolved, setTheme } = useTheme();

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-1)]">
      <header className="mx-auto flex h-16 w-full max-w-[1120px] items-center justify-between px-5">
        <Link to="/" aria-label="Parley home" className="flex items-center gap-2.5">
          <Logo size={20} className="text-[var(--text-1)]" />
          <span className="text-[17px] font-semibold tracking-[-0.01em]">Parley</span>
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-7 text-[14px] text-[var(--text-2)] sm:flex">
          <a href="#how-it-works" className="transition-colors hover:text-[var(--text-1)]">
            How it works
          </a>
          <a href="#features" className="transition-colors hover:text-[var(--text-1)]">
            Features
          </a>
          <a href="#channels" className="transition-colors hover:text-[var(--text-1)]">
            Channels
          </a>
          <Link to="/pricing" className="transition-colors hover:text-[var(--text-1)]">
            Pricing
          </Link>
        </nav>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={resolved === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            onClick={() => setTheme(resolved === "dark" ? "light" : "dark")}
            className="flex h-10 w-10 items-center justify-center rounded-[var(--r-md)] bg-[var(--bg-surface-2)] text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]"
          >
            {resolved === "dark" ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
          </button>
          <Link to="/login" className={quietButton + " h-10 px-4 text-[14px]"}>
            Sign in
          </Link>
        </div>
      </header>

      <main>
        <section className="mx-auto w-full max-w-[1120px] px-5 pb-16 pt-14 sm:pb-24 sm:pt-24">
          <BlurFade className="max-w-[760px]">
            <h1 className="text-[38px] font-semibold leading-[42px] tracking-[-0.03em] sm:text-[56px] sm:leading-[60px]">
              Answer customers from what you already know.
            </h1>
            <p className="mt-5 max-w-[56ch] text-[17px] leading-7 text-[var(--text-2)]">
              Parley learns from your website, your files, and a short interview. It answers customers on your website,
              WhatsApp, and Instagram DMs. When it is unsure, it asks you once and remembers the answer.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to="/login" className={inkButton}>
                Start free
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <a href="#how-it-works" className={quietButton}>
                See how it works
              </a>
            </div>
            <p className="mt-5 text-[13px] text-[var(--text-3)]">
              Works on a phone. No help docs needed to start.
            </p>
          </BlurFade>
        </section>

        <section
          id="how-it-works"
          aria-labelledby="how-it-works-title"
          className="mx-auto w-full max-w-[1120px] scroll-mt-6 px-5 py-14 sm:py-20"
        >
          <h2
            id="how-it-works-title"
            className="text-[26px] font-semibold leading-8 tracking-[-0.02em] sm:text-[32px] sm:leading-10"
          >
            Setup is a conversation
          </h2>
          <p className="mt-3 max-w-[60ch] text-[15px] leading-6 text-[var(--text-2)]">
            Most small businesses have no help docs. Parley starts from what you know and builds the rest with you.
          </p>
          <Stagger className="mt-9 grid grid-cols-1 gap-x-10 gap-y-9 md:grid-cols-3">
            {steps.map((step) => (
              <Reveal key={step.number} className="flex min-w-0 flex-col gap-2">
                <span className="tabular text-[13px] font-medium text-[var(--text-3)]">{step.number}</span>
                <h3 className="text-[19px] font-semibold tracking-[-0.01em]">{step.title}</h3>
                <p className="text-[15px] leading-6 text-[var(--text-2)]">{step.body}</p>
              </Reveal>
            ))}
          </Stagger>
        </section>

        <section
          id="features"
          aria-labelledby="features-title"
          className="mx-auto w-full max-w-[1120px] scroll-mt-6 px-5 py-14 sm:py-20"
        >
          <h2
            id="features-title"
            className="text-[26px] font-semibold leading-8 tracking-[-0.02em] sm:text-[32px] sm:leading-10"
          >
            Built to stay true to your business
          </h2>
          <Stagger className="mt-9 grid grid-cols-1 gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((feature) => (
              <Reveal key={feature.title} className="flex min-w-0 flex-col gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-[var(--r-md)] bg-[var(--bg-surface-2)] text-[var(--text-1)]">
                  <feature.icon size={18} aria-hidden="true" />
                </span>
                <h3 className="text-[17px] font-semibold tracking-[-0.01em]">{feature.title}</h3>
                <p className="text-[15px] leading-6 text-[var(--text-2)]">{feature.body}</p>
              </Reveal>
            ))}
          </Stagger>
        </section>

        <section
          id="channels"
          aria-labelledby="channels-title"
          className="mx-auto w-full max-w-[1120px] scroll-mt-6 px-5 py-14 sm:py-20"
        >
          <h2
            id="channels-title"
            className="text-[26px] font-semibold leading-8 tracking-[-0.02em] sm:text-[32px] sm:leading-10"
          >
            Meet customers where they write
          </h2>
          <div className="mt-9 grid grid-cols-1 gap-4 md:grid-cols-3">
            {channels.map((channel) => (
              <div
                key={channel.name}
                className="flex min-w-0 flex-col gap-2 rounded-[var(--r-xl)] bg-[var(--bg-surface)] p-6"
              >
                <channel.icon size={20} aria-hidden="true" className="text-[var(--text-1)]" />
                <h3 className="mt-1 text-[17px] font-semibold tracking-[-0.01em]">{channel.name}</h3>
                <p className="text-[15px] leading-6 text-[var(--text-2)]">{channel.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto w-full max-w-[1120px] px-5 pb-16 sm:pb-24">
          <div className="flex flex-col items-start gap-5 rounded-[var(--r-xl)] bg-[var(--bg-surface)] px-6 py-10 sm:px-10 sm:py-12">
            <h2 className="max-w-[24ch] text-[26px] font-semibold leading-8 tracking-[-0.02em] sm:text-[32px] sm:leading-10">
              Start with a short interview
            </h2>
            <p className="max-w-[56ch] text-[15px] leading-6 text-[var(--text-2)]">
              Name your business, answer a few questions, and review the facts Parley writes. Then put the chat widget on
              your site or connect WhatsApp.
            </p>
            <ul className="flex flex-col gap-2 text-[15px] text-[var(--text-2)]">
              {["Free plan to start", "Works with an interview alone", "Setup in minutes on your phone"].map((item) => (
                <li key={item} className="flex items-center gap-2.5">
                  <Check size={16} aria-hidden="true" className="text-[var(--ok)]" />
                  {item}
                </li>
              ))}
            </ul>
            <Link to="/login" className={inkButton + " mt-2"}>
              Start free
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-[1120px] flex-col gap-3 px-5 pb-10 pt-4 text-[13px] text-[var(--text-3)] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <Logo size={16} className="text-[var(--text-2)]" />
          <span>Parley</span>
        </div>
        <div className="flex items-center gap-5">
          <Link to="/pricing" className="transition-colors hover:text-[var(--text-1)]">
            Pricing
          </Link>
          <Link to="/login" className="transition-colors hover:text-[var(--text-1)]">
            Sign in
          </Link>
          <span className="tabular">© 2026 Parley</span>
        </div>
      </footer>
    </div>
  );
}
