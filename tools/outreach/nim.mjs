// NVIDIA NIM's hosted API. It takes text only, so papers arrive as page text.
// Default model: on a 16-page paper (27 Dec 2026) it took 39 s and all five
// quotes were exact. Other hosted models were slower, timed out or misquoted.
const URL_ = 'https://integrate.api.nvidia.com/v1/chat/completions';
export const NIM_MODEL = process.env.NIM_MODEL || 'nvidia/nemotron-3.5-super-vl-120b-a12b';

export class NimError extends Error {}

// Not every hosted model enforces the schema, so check the reply ourselves.
export function matches(schema, value) {
  if (schema.type === 'object') {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
      && schema.required.every((key) => matches(schema.properties[key], value[key]));
  }
  if (schema.type === 'array') return Array.isArray(value) && value.every((v) => matches(schema.items, v));
  if (schema.type === 'integer') return Number.isInteger(value);
  return typeof value === 'string' && (!schema.enum || schema.enum.includes(value));
}

export async function askNim({ system, prompt, schema }) {
  const res = await fetch(URL_, {
    method: 'POST',
    signal: AbortSignal.timeout(240000),
    headers: { Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: NIM_MODEL,
      max_tokens: 16000,
      temperature: 0.2,
      response_format: { type: 'json_schema', json_schema: { name: 'reply', schema, strict: true } },
      messages: [
        { role: 'system', content: `${system}\n\nReply with one JSON object matching this schema and nothing else:\n${JSON.stringify(schema)}` },
        { role: 'user', content: prompt },
      ],
    }),
  }).catch((error) => {
    throw new NimError(error.name === 'TimeoutError' ? 'NVIDIA NIM took over 4 minutes. Try again.' : `Could not reach NVIDIA NIM: ${error.message}`);
  });
  if (res.status === 401 || res.status === 403) throw new NimError('NVIDIA rejected the key. Check NVIDIA_API_KEY in .env.local.');
  if (res.status === 429) throw new NimError('NVIDIA NIM rate limit reached. Try again in a minute.');
  if (!res.ok) throw new NimError(`NVIDIA NIM error ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const choice = (await res.json()).choices?.[0];
  let reply;
  try {
    reply = JSON.parse(choice.message.content.replace(/^\s*```(?:json)?|```\s*$/g, ''));
  } catch {
    throw new NimError(`NVIDIA NIM returned no usable JSON (${choice?.finish_reason || 'empty reply'}). Try again.`);
  }
  if (!matches(schema, reply)) throw new NimError('NVIDIA NIM returned an incomplete reply. Try again.');
  return reply;
}
