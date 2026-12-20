import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  ArrowRight,
  BellRing,
  BookOpen,
  Check,
  ChevronDown,
  Database,
  Gauge,
  Globe,
  GraduationCap,
  Menu,
  MessageSquareText,
  ShieldCheck,
  X,
} from 'lucide-react'
import type { PageId } from '../types'

interface LandingPageProps {
  onEnterApp: (targetPage?: PageId) => void
}

function Reveal({
  children,
  delay = 0,
  className = '',
}: {
  children: ReactNode
  delay?: number
  className?: string
}) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { threshold: 0.15, rootMargin: '0px 0px -80px 0px' }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={`transition-all duration-700 ease-out will-change-transform ${
        visible
          ? 'opacity-100 translate-y-0 scale-100'
          : 'opacity-0 translate-y-8 scale-[0.98]'
      } ${className}`}
    >
      {children}
    </div>
  )
}

const DEMO_PROMPTS = [
  {
    id: 'en',
    label: 'English',
    question: 'Which students have overdue fees above NPR 5,000?',
    answer:
      '7 students currently have overdue balances of NPR 15,000 each (total pending balance: NPR 175,000 across 20 fee records).',
    meta: 'Source: fees table · Read-only check',
  },
  {
    id: 'roman',
    label: 'Roman Nepali',
    question: '75% bhanda kam attendance kasko cha?',
    answer:
      '12 jana students ko attendance 66.7% cha (75% threshold bhanda kam). Overall institute attendance 80.0% cha.',
    meta: 'Source: attendance table · Dynamic threshold filter',
  },
  {
    id: 'nepali',
    label: 'नेपाली',
    question: 'मिडटर्म परीक्षाको औसत नतिजा कति छ?',
    answer:
      'Midterm Exam 2026 को औसत नतिजा 67.6% रहेको छ — Database Systems & SQL मा 73.0% र AI & Python Foundations मा 62.2%।',
    meta: 'Source: exam_results table · Live aggregation',
  },
] as const

const TRUST_STATS = [
  {
    value: '3 scripts',
    text: 'Ask and draft naturally in English, Roman Nepali, or Devanagari नेपाली.',
  },
  {
    value: '100%',
    text: 'Read-only Copilot design—never alters or deletes your institute records.',
  },
  {
    value: 'Up to 87%',
    text: 'Lower AI API spend via automatic fast-model routing and 24-hour caching.',
  },
  {
    value: '4 modules',
    text: 'Copilot, Teacher Studio, Alerts & Reminders, and AI Routing live today.',
  },
]

const MODULES: Array<{
  id: PageId
  title: string
  description: string
  detail: string
  icon: typeof MessageSquareText
}> = [
  {
    id: 'overview',
    title: 'Management Copilot',
    description:
      'Ask plain questions about fees, attendance, enrollments, or exam averages and get answers directly from your live database.',
    detail: 'Supports English, Roman Nepali & नेपाली · Strictly read-only',
    icon: MessageSquareText,
  },
  {
    id: 'teacher-studio',
    title: 'Teacher Studio',
    description:
      'Turn any subject, topic, and class duration into a structured lesson plan or student-ready study notes in seconds.',
    detail: 'Structured outlines teachers can review and use right away',
    icon: BookOpen,
  },
  {
    id: 'alerts-reminders',
    title: 'Alerts & Reminders',
    description:
      'Track low attendance, consecutive absences, declining marks, and upcoming fee reminders before students fall behind.',
    detail: 'Configurable institute rules for attendance, marks & fees',
    icon: BellRing,
  },
  {
    id: 'ai-routing-memory',
    title: 'AI Routing & Cost Control',
    description:
      'Automatically picks fast, low-cost models for routine prompts, caches repeated questions, and enforces daily institute limits.',
    detail: 'Full token & cost logging per request · Up to 87% lower spend',
    icon: Gauge,
  },
]

const STEPS = [
  {
    number: '01',
    title: 'Connect your institute records',
    description:
      'Students, courses, fees, attendance, and exam results stay cleanly separated by institute ID.',
  },
  {
    number: '02',
    title: 'Ask or prepare in your own language',
    description:
      'Admins check live numbers in English or Nepali while teachers generate lesson plans and notes in one workspace.',
  },
  {
    number: '03',
    title: 'Keep quality and API spend predictable',
    description:
      'Smart routing, 24-hour caching, and daily caps log every request with latency, tokens, and exact cost.',
  },
]

const PRICING = [
  {
    name: 'Starter',
    price: 'NPR 0',
    period: '/ month',
    description: 'For small coaching centers testing AI workflows.',
    cta: 'Try live demo',
    featured: false,
    features: [
      'Up to 150 active students',
      'Management Copilot (read-only)',
      'Teacher Studio lesson & note builder',
      'Daily AI request cap with cost logs',
    ],
  },
  {
    name: 'Institute',
    price: 'NPR 4,900',
    period: '/ month',
    description: 'For growing schools, colleges, and training institutes.',
    cta: 'Explore in live demo',
    featured: true,
    features: [
      'Up to 1,000 active students',
      'All 4 live AI modules included',
      'English, Roman Nepali & नेपाली support',
      'Smart model routing & 24h response cache',
      'Custom attendance, exam & fee alert rules',
    ],
  },
  {
    name: 'Multi-Campus',
    price: 'Custom',
    period: '',
    description: 'For school groups needing dedicated isolation and controls.',
    cta: 'Preview workspace',
    featured: false,
    features: [
      'Unlimited branches & tenant isolation',
      'Custom monthly AI budgets per campus',
      'Dedicated onboarding & migration help',
      'Role-based access & audit reporting',
    ],
  },
]

const FAQS = [
  {
    q: 'Can the Management Copilot edit or delete our student or fee records?',
    a: 'No. The Copilot is strictly read-only and checks user role permissions before querying. It can summarize fees, attendance, and exams or draft reminders, but it never modifies or deletes database records.',
  },
  {
    q: 'Does DPLMS work in Nepali as well as English?',
    a: 'Yes. Admins can ask questions in English, Roman Nepali, or Devanagari नेपाली, and the Copilot replies in the same script using your live institute numbers.',
  },
  {
    q: 'How does DPLMS keep AI costs affordable for local institutes?',
    a: 'Instead of sending every prompt to an expensive model, the AI Routing layer sends simpler requests to fast low-cost models, caches identical questions for 24 hours, and enforces daily institute quotas.',
  },
  {
    q: 'Do I need to sign up to try the platform?',
    a: 'No. Click "Try the live demo" anywhere on this page to open the working workspace immediately with sample institute data.',
  },
]

export default function LandingPage({ onEnterApp }: LandingPageProps) {
  const [activePrompt, setActivePrompt] = useState(0)
  const [openFaq, setOpenFaq] = useState<number | null>(0)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const currentDemo = DEMO_PROMPTS[activePrompt]

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Navbar */}
           {/* Floating Navbar */}
      <div className="sticky top-3 z-40 px-4">
        <header className="mx-auto max-w-5xl rounded-full border border-slate-200/80 bg-white/85 px-5 py-2.5 shadow-sm backdrop-blur-md">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="flex items-center gap-2 text-left cursor-pointer"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-white">
                <GraduationCap className="h-4 w-4" />
              </span>
              <span className="text-base font-bold tracking-tight text-slate-900">
                DP <span className="text-brand">LMS</span>
              </span>
            </button>

            <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex">
              <a href="#features" className="transition-colors hover:text-slate-900">
                Features
              </a>
              <a href="#how-it-works" className="transition-colors hover:text-slate-900">
                How it works
              </a>
              <a href="#pricing" className="transition-colors hover:text-slate-900">
                Pricing
              </a>
              <a href="#faq" className="transition-colors hover:text-slate-900">
                FAQ
              </a>
            </nav>

            <div className="hidden items-center md:flex">
              <button
                type="button"
                onClick={() => onEnterApp('overview')}
                className="group inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white transition-all hover:bg-brand-dark cursor-pointer"
              >
                Live demo
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
            </div>

            <button
              type="button"
              aria-label="Toggle menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="rounded-full p-1.5 text-slate-700 hover:bg-slate-100 md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </header>

        {mobileMenuOpen && (
          <div className="mx-auto mt-2 max-w-5xl rounded-2xl border border-slate-200 bg-white p-5 shadow-lg md:hidden">
            <div className="flex flex-col gap-3 text-base font-medium text-slate-700">
              <a href="#features" onClick={() => setMobileMenuOpen(false)}>
                Features
              </a>
              <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)}>
                How it works
              </a>
              <a href="#pricing" onClick={() => setMobileMenuOpen(false)}>
                Pricing
              </a>
              <a href="#faq" onClick={() => setMobileMenuOpen(false)}>
                FAQ
              </a>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false)
                  onEnterApp('overview')
                }}
                className="mt-2 inline-flex items-center justify-center gap-2 rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white"
              >
                Try the live demo
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>


      {/* Hero */}
      <section className="relative overflow-hidden bg-hero-grid">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-gradient-to-b from-brand-soft/60 to-transparent" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-6 py-20 lg:grid-cols-12 lg:py-24">
          <div className="animate-fade-up lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-brand/20 bg-brand-soft px-3.5 py-1.5 text-sm font-medium text-brand-dark">
              <Globe className="h-4 w-4" />
              Built for institutes · English, Roman Nepali &amp; नेपाली
            </div>

            <h1 className="mt-6 text-4xl font-bold leading-[1.1] tracking-tight text-slate-900 sm:text-5xl">
              Run your institute{' '}
              <span className="text-brand">without chasing spreadsheets.</span>
            </h1>

            <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-600">
              DPLMS brings your student records, fee dues, attendance alerts, and teacher
              prep into one calm workspace—with a read-only AI Copilot that answers in your
              own language.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={() => onEnterApp('overview')}
                className="group inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3.5 text-base font-semibold text-white shadow-sm transition-all hover:bg-brand-dark hover:shadow cursor-pointer"
              >
                Try the live demo
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
              <a
                href="#pricing"
                className="inline-flex items-center rounded-full border border-slate-300 bg-white px-6 py-3.5 text-base font-semibold text-slate-800 transition-colors hover:border-slate-400 hover:bg-slate-50"
              >
                See pricing
              </a>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-sm font-medium text-slate-600">
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-brand" />
                Read-only Copilot safety
              </span>
              <span className="inline-flex items-center gap-2">
                <Database className="h-4 w-4 text-brand" />
                Grounded in live records
              </span>
              <span className="inline-flex items-center gap-2">
                <Gauge className="h-4 w-4 text-brand" />
                Smart AI cost routing
              </span>
            </div>
          </div>

          {/* Interactive Product Preview */}
          <div className="animate-fade-up lg:col-span-6">
            <div className="relative rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-200/60">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                  <span className="ml-2 text-sm font-semibold text-slate-700">
                    Management Copilot · Live Preview
                  </span>
                </div>
                <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-dark">
                  Read-only
                </span>
              </div>

              {/* Language switcher tabs */}
              <div className="mt-4 flex flex-wrap gap-2">
                {DEMO_PROMPTS.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActivePrompt(idx)}
                    className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-all duration-200 cursor-pointer ${
                      activePrompt === idx
                        ? 'bg-brand text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Sample Q&A */}
              <div key={currentDemo.id} className="animate-fade-up mt-5 space-y-4">
                <div className="ml-auto max-w-[88%] rounded-2xl rounded-tr-sm bg-slate-900 px-4 py-3 text-[15px] text-white">
                  {currentDemo.question}
                </div>

                <div className="rounded-2xl rounded-tl-sm border border-brand/15 bg-brand-soft/60 p-4">
                  <p className="text-[15px] leading-relaxed text-slate-800">
                    {currentDemo.answer}
                  </p>
                  <p className="mt-3 text-xs font-medium text-brand-dark">
                    {currentDemo.meta}
                  </p>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-sm text-slate-500">
                <span>Try your own question inside the workspace</span>
                <button
                  type="button"
                  onClick={() => onEnterApp('overview')}
                  className="group inline-flex items-center gap-1 font-semibold text-brand hover:text-brand-dark cursor-pointer"
                >
                  Open app
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                </button>
              </div>

              {/* Subtle floating callout */}
              <div className="animate-float-slow mt-4 hidden items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-md sm:inline-flex lg:absolute lg:-bottom-5 lg:-left-5 lg:mt-0">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                Up to 87% lower AI cost with smart routing
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Soft-Mint Trust Strip */}
      <section className="border-y border-brand/10 bg-brand-soft/50">
        <div className="mx-auto grid max-w-6xl gap-8 px-6 py-12 sm:grid-cols-2 lg:grid-cols-4">
          {TRUST_STATS.map((stat, idx) => (
            <Reveal key={stat.value} delay={idx * 70}>
              <p className="text-3xl font-bold tracking-tight text-brand">{stat.value}</p>
              <p className="mt-1.5 text-[15px] leading-relaxed text-slate-700">
                {stat.text}
              </p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Features */}
      <section id="features" className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
        <Reveal className="max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-wider text-brand">
            What&apos;s inside DPLMS
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Built around the daily work of admins and teachers.
          </h2>
          <p className="mt-3 text-lg text-slate-600">
            Every module solves a concrete bottleneck—without burying staff in complex
            menus.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-6 md:grid-cols-2">
          {MODULES.map((mod, idx) => {
            const Icon = mod.icon
            return (
              <Reveal key={mod.id} delay={idx * 80} className="h-full">
                <div className="group flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-white p-7 transition-all duration-300 hover:-translate-y-1 hover:border-brand/40 hover:shadow-lg hover:shadow-slate-200/60">
                  <div>
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand transition-transform duration-300 group-hover:scale-105">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-5 text-xl font-bold text-slate-900">{mod.title}</h3>
                    <p className="mt-2.5 text-base leading-relaxed text-slate-600">
                      {mod.description}
                    </p>
                  </div>

                  <div className="mt-6 flex items-center justify-between gap-4 border-t border-slate-100 pt-4">
                    <span className="text-sm font-medium text-slate-500">
                      {mod.detail}
                    </span>
                    <button
                      type="button"
                      onClick={() => onEnterApp(mod.id)}
                      className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-brand transition-colors group-hover:text-brand-dark cursor-pointer"
                    >
                      Open
                      <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                    </button>
                  </div>
                </div>
              </Reveal>
            )
          })}
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="border-y border-slate-200/80 bg-slate-50">
        <div className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
          <Reveal className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-wider text-brand">
              How it works
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              From scattered files to clear answers in three steps.
            </h2>
          </Reveal>

          <div className="mt-12 grid gap-8 md:grid-cols-3">
            {STEPS.map((step, idx) => (
              <Reveal key={step.number} delay={idx * 90} className="h-full">
                <div className="h-full rounded-2xl border border-slate-200 bg-white p-7 transition-all duration-300 hover:-translate-y-0.5 hover:border-brand/30 hover:shadow-md hover:shadow-slate-200/50">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-brand-dark">
                    {step.number}
                  </span>
                  <h3 className="mt-5 text-xl font-bold text-slate-900">{step.title}</h3>
                  <p className="mt-2.5 text-base leading-relaxed text-slate-600">
                    {step.description}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
        <Reveal className="max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-wider text-brand">
            Simple pricing
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Clear plans sized for Nepali schools and institutes.
          </h2>
          <p className="mt-3 text-lg text-slate-600">
            Start free with the live demo—upgrade only when your campus is ready.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-6 lg:grid-cols-3">
          {PRICING.map((plan, idx) => (
            <Reveal key={plan.name} delay={idx * 90} className="h-full">
              <div
                className={`flex h-full flex-col justify-between rounded-2xl p-8 transition-all duration-300 hover:-translate-y-1 ${
                  plan.featured
                    ? 'border-2 border-brand bg-white shadow-xl shadow-brand/10'
                    : 'border border-slate-200 bg-white hover:border-slate-300 hover:shadow-md'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-bold text-slate-900">{plan.name}</h3>
                    {plan.featured && (
                      <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-dark">
                        Most popular
                      </span>
                    )}
                  </div>

                  <div className="mt-5 flex items-baseline gap-1">
                    <span className="text-4xl font-bold tracking-tight text-slate-900">
                      {plan.price}
                    </span>
                    {plan.period && (
                      <span className="text-base font-medium text-slate-500">
                        {plan.period}
                      </span>
                    )}
                  </div>

                  <p className="mt-3 text-base text-slate-600">{plan.description}</p>

                  <ul className="mt-6 space-y-3.5 border-t border-slate-100 pt-6">
                    {plan.features.map((feat) => (
                      <li
                        key={feat}
                        className="flex items-start gap-2.5 text-[15px] text-slate-700"
                      >
                        <Check className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onEnterApp('overview')}
                  className={`mt-8 w-full rounded-full px-5 py-3 text-base font-semibold transition-colors cursor-pointer ${
                    plan.featured
                      ? 'bg-brand text-white hover:bg-brand-dark'
                      : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  {plan.cta}
                </button>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="border-t border-slate-200/80 bg-slate-50">
        <div className="mx-auto max-w-3xl px-6 py-20 lg:py-24">
          <Reveal className="text-center">
            <p className="text-sm font-semibold uppercase tracking-wider text-brand">
              Common questions
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              Straight answers before you try it.
            </h2>
          </Reveal>

          <Reveal delay={100}>
            <div className="mt-10 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx
                return (
                  <div key={item.q} className="p-6">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 text-left cursor-pointer"
                    >
                      <span className="text-lg font-semibold text-slate-900">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`h-5 w-5 shrink-0 text-slate-500 transition-transform duration-300 ${
                          isOpen ? 'rotate-180 text-brand' : ''
                        }`}
                      />
                    </button>
                    <div
                      className={`grid transition-all duration-300 ease-out ${
                        isOpen ? 'grid-rows-[1fr] opacity-100 mt-3' : 'grid-rows-[0fr] opacity-0'
                      }`}
                    >
                      <div className="overflow-hidden">
                        <p className="text-base leading-relaxed text-slate-600">
                          {item.a}
                        </p>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </Reveal>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <Reveal>
          <div className="flex flex-col items-start justify-between gap-6 rounded-3xl bg-brand px-8 py-12 text-white sm:px-12 lg:flex-row lg:items-center">
            <div className="max-w-xl">
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
                See DPLMS running on live institute data.
              </h2>
              <p className="mt-3 text-lg text-emerald-100">
                Open the workspace right now—test the multilingual Copilot, generate a
                lesson plan, or inspect live AI routing logs.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onEnterApp('overview')}
              className="group inline-flex shrink-0 items-center gap-2 rounded-full bg-white px-7 py-3.5 text-base font-semibold text-brand-dark transition-all hover:bg-emerald-50 hover:shadow cursor-pointer"
            >
              Open live demo
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>
          </div>
        </Reveal>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-slate-50/70">
        <div className="mx-auto max-w-6xl px-6 py-16">
          <div className="grid gap-10 md:grid-cols-12">
            {/* Brand column */}
            <div className="md:col-span-4">
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                className="flex items-center gap-2.5 text-left cursor-pointer"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand text-white">
                  <GraduationCap className="h-5 w-5" />
                </span>
                <span className="text-lg font-bold tracking-tight text-slate-900">
                  DP <span className="text-brand">LMS</span>
                </span>
              </button>
              <p className="mt-4 max-w-xs text-[15px] leading-relaxed text-slate-600">
                Calm, AI-assisted operations for schools, colleges, and training
                institutes.
              </p>
              <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-brand-dark">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Live demo online
              </div>
            </div>

            {/* Modules column */}
            <div className="md:col-span-3">
              <p className="text-sm font-semibold text-slate-900">Modules</p>
              <ul className="mt-4 space-y-3 text-[15px] text-slate-600">
                <li>
                  <button
                    type="button"
                    onClick={() => onEnterApp('overview')}
                    className="transition-colors hover:text-brand cursor-pointer"
                  >
                    Management Copilot
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onEnterApp('teacher-studio')}
                    className="transition-colors hover:text-brand cursor-pointer"
                  >
                    Teacher Studio
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onEnterApp('alerts-reminders')}
                    className="transition-colors hover:text-brand cursor-pointer"
                  >
                    Alerts &amp; Reminders
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onEnterApp('ai-routing-memory')}
                    className="transition-colors hover:text-brand cursor-pointer"
                  >
                    AI Routing &amp; Cost Control
                  </button>
                </li>
              </ul>
            </div>

            {/* Navigation column */}
            <div className="md:col-span-2">
              <p className="text-sm font-semibold text-slate-900">Overview</p>
              <ul className="mt-4 space-y-3 text-[15px] text-slate-600">
                <li>
                  <a href="#features" className="transition-colors hover:text-brand">
                    Features
                  </a>
                </li>
                <li>
                  <a href="#how-it-works" className="transition-colors hover:text-brand">
                    How it works
                  </a>
                </li>
                <li>
                  <a href="#pricing" className="transition-colors hover:text-brand">
                    Pricing
                  </a>
                </li>
                <li>
                  <a href="#faq" className="transition-colors hover:text-brand">
                    FAQ
                  </a>
                </li>
              </ul>
            </div>

            {/* Action column */}
            <div className="md:col-span-3">
              <p className="text-sm font-semibold text-slate-900">Try the workspace</p>
              <p className="mt-4 text-[15px] leading-relaxed text-slate-600">
                Explore real institute workflows with sample data—no signup required.
              </p>
              <button
                type="button"
                onClick={() => onEnterApp('overview')}
                className="group mt-5 inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white transition-all hover:bg-brand-dark cursor-pointer"
              >
                Open live demo
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-slate-200 pt-6 text-sm text-slate-500 sm:flex-row">
            <p>© 2026 DigitalPathshala LMS. Built for schools &amp; institutes.</p>
            <p className="font-medium text-slate-600">
              English · Roman Nepali · नेपाली
            </p>
          </div>
        </div>
      </footer>

    </div>
  )
}
