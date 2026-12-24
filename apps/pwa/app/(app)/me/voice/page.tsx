import { Mic } from "lucide-react";
import { OptionRow } from "@/components/choice";
import { Card, IconBubble, SwitchRow } from "@/components/rows";
import { BackButton, Screen, ScreenHeader, SectionTitle } from "@/components/screen";
import { Steps } from "@/components/steps";
import { Input } from "@/components/ui/input";
import { getPlatform } from "@/lib/platform";
import { isSpeechRecognitionSupported } from "@/lib/use-speech-recognition";
import {
  SPEECH_RECOGNITION_LANGUAGES,
  useSpeechRecognitionSettings,
} from "@/lib/use-speech-recognition-settings";

export function VoicePage() {
  return (
    <Screen
      className="px-4 pb-6"
      header={<ScreenHeader left={<BackButton href="/me" />} title="Voice input" />}
    >
      {isSpeechRecognitionSupported() ? <VoiceSettings /> : <KeyboardMic />}
    </Screen>
  );
}

function VoiceSettings() {
  const { settings, update } = useSpeechRecognitionSettings();
  return (
    <>
      <Card className="mt-2 first:mt-2">
        <SwitchRow
          label="Listen straight away"
          description="The mic starts when you open Add"
          checked={settings.autoStart}
          onCheckedChange={(autoStart) => update({ autoStart })}
        />
      </Card>
      <SectionTitle>Language you speak</SectionTitle>
      {SPEECH_RECOGNITION_LANGUAGES.map((l) => (
        <OptionRow
          key={l.value}
          title={l.label}
          selected={l.value === settings.lang}
          onSelect={() => update({ lang: l.value })}
        />
      ))}
    </>
  );
}

/** Where the app can't listen itself, like the installed app on iPhone. */
function KeyboardMic() {
  const isIos = getPlatform().os === "ios";
  return (
    <>
      <Card className="mt-2 text-center first:mt-2">
        <IconBubble icon={Mic} size={64} className="mx-auto" />
        <h2 className="mt-3 font-display text-[22px] font-semibold">Use the mic on your keyboard</h2>
        <p className="mt-1 text-soft">
          Open Add, tap the text, then tap the mic on your keyboard and talk.
        </p>
      </Card>
      {isIos && (
        <>
          <SectionTitle>No mic on your keyboard?</SectionTitle>
          <Steps
            steps={[
              <>
                Open <b>Settings</b> on your iPhone
              </>,
              <>
                Tap <b>General</b>, then <b>Keyboard</b>
              </>,
              <>
                Turn on <b>Enable Dictation</b>
              </>,
            ]}
          />
        </>
      )}
      <p className="px-1 pt-4 text-sm text-muted-foreground">
        It listens in the language of your keyboard. Switch keyboard to switch language.
      </p>
      <SectionTitle>Try it</SectionTitle>
      <Input aria-label="Try dictation" placeholder="Tap here, then the mic" />
    </>
  );
}
