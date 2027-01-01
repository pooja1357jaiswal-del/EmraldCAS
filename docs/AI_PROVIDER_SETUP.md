# AI Provider Setup

Set these **server-only** environment variables in `.env.local` (never expose in `NEXT_PUBLIC_*` or client components):

```env
AI_PROVIDER_API_KEY=your_provider_api_key
AI_PROVIDER_BASE_URL=https://api.openai.com/v1
AI_PROVIDER_MODEL=gpt-4o-mini
```

Any OpenAI-compatible `/chat/completions` provider is supported. If credentials are missing, `/ai-assistant` clearly displays **AI Provider Not Configured** and returns HTTP `503` without fabricating responses.
