import { memo } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'

const markdownComponents: Components = {
  h1: ({ children }) => <h1 className="mt-3 mb-1.5 text-base font-semibold text-gray-900 first:mt-0">{children}</h1>,
  h2: ({ children }) => <h2 className="mt-3 mb-1.5 text-sm font-semibold text-gray-900 first:mt-0">{children}</h2>,
  h3: ({ children }) => <h3 className="mt-2.5 mb-1 text-sm font-medium text-gray-900 first:mt-0">{children}</h3>,
  p: ({ children }) => <p className="mb-2 leading-relaxed text-gray-800 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="mb-2 list-disc space-y-1 pl-5 text-gray-800 last:mb-0">{children}</ul>,
  ol: ({ children }) => <ol className="mb-2 list-decimal space-y-1 pl-5 text-gray-800 last:mb-0">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="my-2 border-l-2 border-brand bg-brand-soft/40 py-1 pl-3 text-gray-700">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-3 border-line" />,
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-brand underline underline-offset-2 hover:text-brand-dark"
    >
      {children}
    </a>
  ),
  pre: ({ children }) => (
    <pre className="my-2 overflow-x-auto rounded-lg bg-gray-900 p-3 text-xs leading-relaxed text-gray-100 [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-xs [&_code]:text-inherit">
      {children}
    </pre>
  ),
  code: ({ className, children }) => (
    <code
      className={`rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[13px] text-gray-800 ${className ?? ''}`}
    >
      {children}
    </code>
  ),
  table: ({ children }) => (
    <div className="my-2 overflow-x-auto rounded-lg border border-line">
      <table className="w-full border-collapse text-left text-xs">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-page text-gray-700">{children}</thead>,
  th: ({ children }) => <th className="border-b border-line px-3 py-1.5 font-semibold">{children}</th>,
  td: ({ children }) => <td className="border-b border-line px-3 py-1.5 text-gray-700">{children}</td>,
  input: ({ type, checked }) => (
    <input
      type={type}
      checked={Boolean(checked)}
      disabled
      className="mr-1.5 accent-brand align-middle"
    />
  ),
}

interface MarkdownMessageProps {
  content: string
}

export const MarkdownMessage = memo(function MarkdownMessage({ content }: MarkdownMessageProps) {
  return (
    <div className="text-sm break-words">
      <Markdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {content}
      </Markdown>
    </div>
  )
})