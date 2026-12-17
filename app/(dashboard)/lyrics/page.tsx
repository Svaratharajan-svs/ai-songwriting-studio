import { GeneratorForm } from "@/components/generators/generator-form";
export default function LyricsPage() {
  return (
    <>
      <div className="page-heading">
        <span className="eyebrow">FEATURE 01 · 5 CREDITS</span>
        <h1>Lyric generator</h1>
        <p>
          Give your idea a voice. Choose a style, set the mood, and shape your
          next song.
        </p>
      </div>
      <GeneratorForm kind="lyrics" />
    </>
  );
}
