import { GeneratorForm } from "@/components/generators/generator-form";
export default function MusicPromptPage() {
  return (
    <>
      <div className="page-heading">
        <span className="eyebrow">FEATURE 02 · 2 CREDITS</span>
        <h1>Music prompt generator</h1>
        <p>
          Describe the sound in your head. Get a detailed production prompt
          ready for your music tool.
        </p>
      </div>
      <GeneratorForm kind="music_prompt" />
    </>
  );
}
