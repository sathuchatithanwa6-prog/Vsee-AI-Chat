# Vsee AI Chat

A responsive, animated AI chat workspace built with Next.js.

## Features
- Streaming chat through the existing Neon AI Gateway environment.
- Multimodal image and PDF attachments.
- Text and source-code file attachments.
- Requirement-first assistant behavior: asks concise clarifying questions when a task is unclear.
- Responsive dark premium interface, motion effects, and reduced-motion support.
- Server-only AI credentials; keys are never sent to the browser.

## Setup
1. Install Node.js 20.9 or later.
2. Run `npm install`.
3. Set `NEON_AI_GATEWAY_TOKEN` and `NEON_AI_GATEWAY_BASE_URL` in `.env.local` or the hosting provider's server environment.
4. Run `npm run dev` and open http://localhost:3000.

The default model is `gemini-3-8-flash`; override it with `NEON_AI_MODEL` if another multimodal model is configured in the Neon AI Gateway catalog.

## Attachments
Images, PDF documents, and text/code files are supported. Up to five files per message, 4 MB each. The gateway has a 32 MiB request-body limit, so keep attachments within the per-file limit.

## Deploy
Deploy as a Next.js app on Vercel or another compatible Node.js host. Configure the Neon AI Gateway environment variables as server-only secrets. Do not commit secret values.
