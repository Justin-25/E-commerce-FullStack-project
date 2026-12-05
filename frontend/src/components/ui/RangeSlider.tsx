import * as Slider from "@radix-ui/react-slider";

type RangeSliderProps = {
  min: number;
  max: number;
  step: number;
  value: [number, number];
  /** While a handle moves (the boxes beside it follow). */
  onValueChange: (value: [number, number]) => void;
  /** When it's let go (or a key press ends): the moment to search. */
  onValueCommit: (value: [number, number]) => void;
  /** Each handle's name, e.g. ["Minimum price", "Maximum price"]. */
  labels: [string, string];
  /** What a screen reader says for a value, e.g. "₱7,500". */
  valueText: (value: number) => string;
};

/**
 * Figma's price slider: a thin grey track, the chosen part navy, two white handles with a navy ring. Radix Slider does
 * the hard parts: dragging, arrow keys/Page Up/Home/End on each handle, and announcing them as sliders.
 */
export function RangeSlider({ min, max, step, value, onValueChange, onValueCommit, labels, valueText }: RangeSliderProps) {
  return (
    <Slider.Root
      min={min}
      max={max}
      step={step}
      value={value}
      minStepsBetweenThumbs={1}
      onValueChange={(v) => onValueChange([v[0]!, v[1]!])}
      onValueCommit={(v) => onValueCommit([v[0]!, v[1]!])}
      className="relative flex h-6 w-full touch-none select-none items-center"
    >
      <Slider.Track className="relative h-1 grow rounded-full bg-border-default">
        <Slider.Range className="absolute h-full rounded-full bg-bg-inverse" />
      </Slider.Track>
      {labels.map((label, i) => (
        <Slider.Thumb
          key={label}
          aria-label={label}
          aria-valuetext={valueText(value[i]!)}
          className="block size-5 cursor-grab rounded-full border-2 border-bg-inverse bg-bg-page shadow-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus active:cursor-grabbing"
        />
      ))}
    </Slider.Root>
  );
}
