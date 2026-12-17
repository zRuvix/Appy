"use client";

import { useStore } from "@/lib/store";
import { changeSettings, library } from "@/lib/library-store";
import type { Settings } from "@/lib/types";
import { quietButton } from "../modal";
import { Segments } from "../segments";
import { Switch } from "../switch";

/** Buttons on a raised row need the page colour behind them. */
export const rowButton = `${quietButton} bg-background!`;

export function Section({
  title,
  id,
  children,
}: {
  title: string;
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="mt-8 scroll-mt-6">
      <h2 className="mb-2 text-xl font-bold">{title}</h2>
      <div className="divide-y divide-background rounded-panel bg-raised px-4">
        {children}
      </div>
    </section>
  );
}

export function Row({
  title,
  text,
  children,
}: {
  title: string;
  text?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-48">
        <p className="font-semibold">{title}</p>
        {text && <p className="text-sm text-muted">{text}</p>}
      </div>
      {children}
    </div>
  );
}

/** Puts the page colour behind a row of choices. */
export function Inset({ children }: { children: React.ReactNode }) {
  return <div className="[&>div]:bg-background">{children}</div>;
}

export function ChoiceRow<T extends string | number>({
  title,
  text,
  options,
  value,
  onChange,
}: {
  title: string;
  text?: React.ReactNode;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <Row title={title} text={text}>
      <Inset>
        <Segments
          label={title}
          options={options.map((option) => ({
            value: String(option.value),
            label: option.label,
          }))}
          value={String(value)}
          onChange={(chosen) =>
            onChange(
              options.find((option) => String(option.value) === chosen)!.value,
            )
          }
        />
      </Inset>
    </Row>
  );
}

export function SwitchRow({
  title,
  text,
  on,
  onChange,
}: {
  title: string;
  text?: React.ReactNode;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <Row title={title} text={text}>
      <Switch label={title} on={on} onChange={onChange} />
    </Row>
  );
}

type SwitchName = {
  [Name in keyof Settings]: Settings[Name] extends boolean ? Name : never;
}[keyof Settings];

/** A switch for a setting that applies on every device. */
export function SettingSwitch({
  name,
  title,
  text,
}: {
  name: SwitchName;
  title: string;
  text?: React.ReactNode;
}) {
  const { settings } = useStore(library);
  return (
    <SwitchRow
      title={title}
      text={text}
      on={settings[name]}
      onChange={(on) => void changeSettings({ [name]: on })}
    />
  );
}
