# Hands-Free Reels

An Android app that swipes, likes and pauses videos when you say so. It works in any app that
scrolls: Instagram Reels, YouTube Shorts, Snapchat and so on. Speech is recognised on the phone;
no audio is sent anywhere, and the app has no internet permission.

| Say | It does |
|---|---|
| "next", "swipe up", "scroll down" | swipe up: next video |
| "back", "previous", "swipe down", "scroll up" | swipe down: previous video |
| "like", "double tap" | double tap |
| "pause", "play" | single tap |
| "louder", "quieter", "mute", "sound on" | volume |
| "exit app" | the phone's Back button |
| "stop listening" | turns listening off |

It can learn one person's voice from 12 spoken words and then obeys only that voice. Only numbers
describing the voice are stored, on the phone; no recording is kept.

With the switch in the app on, every command needs "phone" first ("phone next").

## Build

Needs JDK 17 or later and the Android SDK (platform 35).

    ./get-model.sh            # speech and voice models, about 64 MB, not kept in git
    ./gradlew assembleDebug   # app/build/outputs/apk/debug/app-debug.apk

## How it works

- `ListenService` keeps the microphone open and feeds `CommandSpotter`.
- `VoiceGate` lets through only sound clearly louder than the video that is playing.
- `Command` holds the phrases, and everyday words that keep other speech from matching them.
- `LearnActivity` learns the owner's voice, `Owner` stores it, and `VoicePrint` compares each
  command with it. On 36 people from Google's Speech Commands recordings it accepted the owner's
  words 96% of the time and other people's 2 to 3%. A loud video lowers the first number. It is a
  convenience, not a security lock.
- `ChromeView` draws the metal shape, which moves with the voice.
- `TouchService` is an accessibility service that makes the touches. It cannot read the screen.

Android only: iPhones do not let one app make touches in another.
