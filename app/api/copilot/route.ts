import { GoogleGenAI } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';

const FALLBACK_LINES: Record<string, string[]> = {
  'race-start': [
    'Green light coming up. Keep your exit clean and watch the apex.',
    'Grid is live. Short-shift out of first if the rear gets loose.',
    'Clean launch wins the first corner. Stay sharp on the chevrons.',
  ],
  pursuit: [
    'Dispatch is stacking units on your tail. Aim for a Pursuit Breaker.',
    'Watch the shoulders for spike strips and break line of sight in the quarter.',
    'Heavy SUVs entering the sector. Keep speed up and dodge the PIT.',
  ],
  'high-speed': [
    'Over 250 km/h! Feather the wheel smoothly and watch oncoming lanes.',
    'Tunnel vision territory. Stay tucked in the slipstream if you catch a lead car.',
  ],
  escaped: [
    'Visual broken. Cooling down nicely — nice driving out there.',
    'Sector clear. You slipped the dragnet clean.',
  ],
  win: [
    'Checkered flag! Clean run across Vesper City.',
    'Dominant pace. Payout cleared into your garage account.',
  ],
  finish: [
    'Run logged. Dial in a turbo or tire upgrade before the next heat.',
    'Solid effort. Check your braking zones on the next lap.',
  ],
};

function pickFallback(reason: string): string {
  const list = FALLBACK_LINES[reason] ?? FALLBACK_LINES['race-start'];
  return list[Math.floor(Math.random() * list.length)];
}

export async function POST(req: NextRequest) {
  let reason = 'race-start';
  let context = '';
  try {
    const body = (await req.json()) as { reason?: unknown; context?: unknown };
    if (typeof body.reason === 'string') reason = body.reason.slice(0, 32);
    if (typeof body.context === 'string') context = body.context.slice(0, 180);
  } catch {
    return NextResponse.json({ text: pickFallback(reason), source: 'fallback' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ text: pickFallback(reason), source: 'fallback' });
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You are the underground street-racing spotter on radio inside Nightline: Vesper City. Reply in 1 punchy sentence under 18 words, gritty and encouraging, no markdown, no emojis.',
      input: `Event: ${reason}. Context: ${context || 'Free roam in Vesper City'}. Give a quick radio callout.`,
    });

    const outputs = (interaction as { outputs?: Array<{ text?: string }> }).outputs;
    const text = outputs?.[outputs.length - 1]?.text?.trim();
    if (text) {
      return NextResponse.json({ text: text.slice(0, 140), source: 'gemini' });
    }
    return NextResponse.json({ text: pickFallback(reason), source: 'fallback' });
  } catch {
    return NextResponse.json({ text: pickFallback(reason), source: 'fallback' });
  }
}
