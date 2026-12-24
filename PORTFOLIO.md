# VeriResearch AI — portfolio notes

**Problem:** Researching multiple sources and organizing evidence is time-consuming. **Purpose:** A GPT Researcher fork with an evidence-first starter and customized interface.

## Technology and architecture

React, TypeScript, Next.js, Tailwind CSS → upstream Python research engine and API → pluggable model/search providers → reports with citations. Agentic planning, retrieval, report generation and history are upstream capabilities.

## Actual contributions

- Blue/cyan theme using existing design tokens, original SVG mark, metadata, welcome/header/history branding.
- Editable evidence-first research starter that asks for primary sources, competing evidence, dates, source links and unresolved questions.
- Source setup, attribution and transparent testing documentation.

## Verification and limitations

SVG and manifest JSON previously validated. Four isolated assertions passed for the extracted prompt/click handler with a simulated textarea. No full React, TypeScript build, lint, runtime, browser smoke test or screenshots; no original PR CI runs and source checkout failed with a certificate-chain error. The starter is not an independent verification engine. Live research requires a configured model and search provider (default OpenAI/Tavily); no paid APIs were used.

## Interview questions

1. **What is agentic research?** A system plans, gathers information, iterates and synthesizes results using tools and models.
2. **What does the search provider do?** Retrieves candidate source material; the model uses it to formulate reports.
3. **How would you prevent unsupported conclusions?** Evaluate source passages, ask for conflicting evidence and explicit uncertainty, and use human review.
4. **What did you implement?** A frontend prompt starter and visual customization, not the underlying agent or citation engine.
5. **How would you test an LLM workflow cheaply?** Use deterministic fixtures and mocked provider responses, then a small controlled real-provider smoke test when approved.

## Resume-ready bullets

- Customized the Apache-2.0 GPT Researcher platform with a blue/cyan Next.js UI and original brand assets.
- Added an evidence-first research starter through the existing research composer to encourage traceable, uncertainty-aware reports.
- Verified prompt insertion and focus with isolated assertions and documented provider and integration-test limitations.

Upstream: [assafelovic/gpt-researcher](https://github.com/assafelovic/gpt-researcher). See [LICENSE](LICENSE).
