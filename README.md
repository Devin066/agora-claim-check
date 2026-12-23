# Claim Check

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D22-brightgreen)](https://nodejs.org/)

A voice agent called Quinn that tests claims. State a claim and Quinn questions you on it, or share a video and ask Quinn what holds up and what needs checking. Built with Next.js and the Agora Conversational AI Engine.

![The Claim Check room: a live transcript, the shared video with a speech timeline, and Quinn's feedback beside the measured cues](docs/screenshot.webp)

> **This is not a lie detector.** The screen measures voice pitch, pauses, eye tilt and wording, but none of these can establish deception. Quinn is instructed never to say that someone lied or told the truth. Treat the result as an experiment, not evidence.

## What It Does

| Mode | How it works | What is sent to the agent |
| --- | --- | --- |
| **Interview Me** | Quinn asks one question at a time. Press **Get Feedback** to end the questions and hear which answers were strong or vague, and what would settle the claim. | Your microphone. The camera is analysed in the browser and never published. |
| **Watch A Video** | Share a browser tab with its sound. Quinn listens silently until you press **Ask Quinn**, then covers the main claim, its support, its weakest point and one fact to check. | The tab's sound. The picture stays in the browser. |

**Stop Quinn** cuts off an answer in either mode.

## What You Can Learn From It

- **Manual turns:** `watch` mode sets start and end of speech to `manual`, so the agent never talks over the video. The client opens a turn with `manualSOS()` and closes it with `manualEOS()`.
- **Tab audio as agent input:** `getDisplayMedia` captures the tab, and `AgoraRTC.createCustomAudioTrack` publishes only its sound.
- **Interrupting and prompting from the UI:** **Stop Quinn** uses `interrupt()`, and **Get Feedback** uses `think()`.
- **Local cues beside a live agent:** Web Audio measures pitch, level and pauses. MediaPipe Face Landmarker measures eye tilt, blinks, mouth and gaze.

## Prerequisites

- [Node.js 22+](https://nodejs.org/en/download/) and [pnpm](https://pnpm.io/installation)
- An [Agora account](https://console.agora.io/) and the [Agora CLI](https://github.com/AgoraIO/cli)
- A microphone for **Interview Me**; a camera is optional
- Chrome or Edge on a computer for **Watch A Video**

Speech recognition, the language model and the voice are managed by Agora, so you need no other API keys. Sessions use your Agora project's Conversational AI usage.

## Run It

1. Clone and install:

   ```bash
   git clone https://github.com/Devin066/agora-claim-check.git
   cd agora-claim-check
   pnpm install
   ```

2. Sign in and create a project with Conversational AI enabled:

   ```bash
   agora login
   agora project create claim-check --feature rtc --feature convoai
   agora project use claim-check
   agora project env write .env.local
   ```

   To use an existing project, skip `create` and pass its name to `agora project use`. You can also copy [`env.local.example`](env.local.example) to `.env.local` and fill in the values from Agora Console.

3. Start the app:

   ```bash
   pnpm dev
   ```

4. Open [http://localhost:3000](http://localhost:3000) and choose a mode. For **Watch A Video**, pick a browser tab and keep **Also share tab audio** on.

### Environment Variables

| Variable | Notes |
| --- | --- |
| `NEXT_PUBLIC_AGORA_APP_ID` | Agora Console → Project → App ID |
| `NEXT_AGORA_APP_CERTIFICATE` | Agora Console → Project → App Certificate. Server-side only. |

## How It Works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./system-architecture-dark.svg">
  <img src="./system-architecture.svg" alt="System architecture">
</picture>

1. The browser gets a combined RTC and RTM token from `/api/generate-agora-token`.
2. `/api/invite-agent` starts the agent with the prompt and turn settings for the chosen `mode`.
3. The browser joins the channel and publishes the microphone or the shared tab's sound.
4. Agora runs Deepgram speech recognition, an OpenAI model and MiniMax speech. Transcripts, agent state and latency arrive over RTM.
5. `/api/stop-conversation` stops the agent when you press **End Session**.

## Make It Yours

- **Questions, feedback and voice:** `app/api/invite-agent/route.ts` holds `INTERVIEW_PROMPT`, `WATCH_PROMPT`, the greetings, the model and the voice.
- **Cues:** `lib/cues/voice.ts`, `face.ts` and `transcript.ts`.
- **Tab capture:** `lib/cues/useSharedVideo.ts`.
- **Session and turn logic:** `components/ConversationComponent.tsx`.
- **Room layout:** `components/room/`.

## Privacy

- Shared sound is transcribed and answered by cloud services through Agora. Get consent before analysing someone else's private conversation.
- Camera and tab pictures are processed in the browser and are not uploaded by this app.
- Face tracking downloads its engine from jsDelivr and its model from Google Storage.

## Limitations

- English only.
- Speakers in a video are not separated, and only one face is tracked.
- Video speech is not transcribed while Quinn is answering.
- Filler words such as "um" may be dropped by speech recognition, so hedge counts can be low.
- The API routes have no sign-in or rate limit. Add both before deploying publicly, or anyone can start sessions on your Agora project.

## Commands

```bash
pnpm dev            # start the dev server
pnpm run doctor     # check prerequisites and .env.local
pnpm run verify     # doctor, lint, types, API contracts and build
```

## Troubleshooting

- **Quinn does not join, or no transcript appears:** run `agora project doctor --deep`.
- **"No sound was shared":** share a browser tab, not a window, with **Also share tab audio** on.
- **Ask Quinn stays disabled while the video plays:** press **Stop Sharing**, then share the tab again.

More detail for contributors and coding agents is in [AGENTS.md](./AGENTS.md) and [docs/ai/RECIPE.md](./docs/ai/RECIPE.md).

## Credits

- Extends Agora's [agent-quickstart-nextjs](https://github.com/AgoraIO-Conversational-AI/agent-quickstart-nextjs).
- Inspired by [Jon Orana's "The AI Interrogation"](https://www.threads.com/@thejonorana/post/Dg386HckTTx). This is an independent project, not affiliated with it.

## License

[MIT](./LICENSE)
