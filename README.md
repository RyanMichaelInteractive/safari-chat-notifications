# Safari Chat Notifications

A small, unofficial userscript for people who keep multiple ChatGPT conversations open in Safari. I made it for my own workflow and am sharing it in case it is useful to someone else.

## What it does

- Plays a two-note chime when a response finishes, including in the foreground.
- Marks background tabs with a yellow circle (🟡) when a reply finishes.
- Plays a distinct three-note chime when a batch of attachments finishes uploading and is ready for submission.
- Marks background tabs with a blue circle (🔵) when an upload is ready.
- Clears the indicators when you return to the tab. It does not submit messages or attachments for you.

The sounds are generated locally. No account beyond your existing ChatGPT session, API key, remote server, or telemetry is required by this script. The script examines page elements on chatgpt.com to detect activity, and does not transmit conversation or attachment data.

## Installation on macOS

1. Install the [Userscripts Safari extension](https://github.com/quoid/userscripts) (available in the Mac App Store), and enable it in Safari Settings > Extensions.
2. Select a scripts folder if Userscripts asks for one.
3. Download [the userscript](safari-chat-notifications.user.js) using the Raw view, or copy its complete contents into a new JavaScript userscript in the Userscripts extension editor. If downloading, place the `.user.js` file in the selected scripts folder.
4. Grant Userscripts permission to run on **chatgpt.com**. There is no need to allow it on every website for this script. Make sure the individual script is enabled in the Userscripts toolbar menu.
5. Refresh your ChatGPT tabs. Only run one copy of the notification script at a time.
6. If sounds are blocked, check Safari Settings > Websites > Auto-Play and allow autoplay for chatgpt.com only. Interacting with the tab may also be necessary before Safari allows audio.

## Compatibility and project status

This is a personal experiment, not an actively maintained product. The V06 detection logic was tested in the author's own macOS Safari setup with Userscripts 4.8.6 in December 2026. Response and upload notifications worked in that environment, including background tab notifications; automated simulations also passed. The public copy changes only the userscript metadata from that working version.

Other browser, macOS, device, ChatGPT interface, and userscript-manager combinations have not been verified. Browser audio rules or background tab suspension can prevent or delay notifications. Changes to ChatGPT's website may break detection. Do not rely on the alerts for time-critical tasks.

Provided as-is, with no warranty, support commitment, or promise of future updates. Consult the repository license for permission terms. This project is independent of and not endorsed by OpenAI or Apple.
