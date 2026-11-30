import type { DetailedHTMLProps, HTMLAttributes } from "react";

type PrintQuoterProps = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
  "data-key": string;
  "data-title"?: string;
  "data-mode"?: "light" | "dark";
  "data-accent"?: string;
  "data-background"?: string;
  "data-foreground"?: string;
  "data-radius"?: string;
  "data-font"?: string;
  "data-font-url"?: string;
};

declare global {
  // Extending React's JSX types needs a namespace.
  namespace JSX {
    interface IntrinsicElements {
      "print-quoter": PrintQuoterProps;
    }
  }
}
