import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { Chip, ErrorText } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { addMinutes, formatTime, localIsoDate, parseTime } from '@/lib/plans';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const parseIso = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/**
 * A date field that opens a month calendar. Plain views, so it works on web and needs no native module.
 * Days before today can't be picked.
 */
export function DatePicker({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  const selected = parseIso(value);
  // The first day of the month on screen.
  const [month, setMonth] = useState(() => new Date(selected.getFullYear(), selected.getMonth(), 1));

  const now = new Date();
  const today = localIsoDate(now);
  const canGoBack = month > new Date(now.getFullYear(), now.getMonth(), 1);
  const year = month.getFullYear();
  const blanks = month.getDay();
  const days = new Date(year, month.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((blanks + days) / 7) * 7 }, (_, i) =>
    i < blanks || i >= blanks + days ? null : new Date(year, month.getMonth(), i - blanks + 1),
  );
  const long: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' };

  const toggle = () => {
    // Always reopen on the chosen date's month.
    if (!open) setMonth(new Date(selected.getFullYear(), selected.getMonth(), 1));
    setOpen(!open);
  };

  const arrow = (label: string, name: string, step: number, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => setMonth(new Date(year, month.getMonth() + step, 1))}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : 1 }}>
      <Text style={{ color: c.primary, fontSize: 24, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ gap: Spacing.two }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Date: ${selected.toLocaleDateString('en-PH', long)}. ${open ? 'Close' : 'Open'} calendar`}
        accessibilityState={{ expanded: open }}
        onPress={toggle}
        style={{
          minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two,
          paddingHorizontal: Spacing.three, borderRadius: Radius.md, borderWidth: 1,
          borderColor: open ? c.primary : c.border, backgroundColor: c.backgroundElement,
        }}>
        <SymbolView name={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }} tintColor={c.primary} size={20} />
        <Text style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: '600' }}>
          {selected.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
        </Text>
        <View style={{ width: 1, height: 24, backgroundColor: c.border }} />
        <SymbolView
          name={
            open
              ? { ios: 'xmark', android: 'close', web: 'close' }
              : { ios: 'arrow.2.squarepath', android: 'repeat', web: 'repeat' }
          }
          tintColor={c.primary}
          size={18}
        />
        <Text style={{ color: c.primary, fontSize: 14, fontWeight: '700' }}>{open ? 'Close' : 'Change'}</Text>
      </Pressable>

      {open ? (
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {arrow('‹', 'Previous month', -1, !canGoBack)}
            <Text accessibilityLiveRegion="polite" style={{ flex: 1, textAlign: 'center', color: c.text, fontSize: 16, fontWeight: '700' }}>
              {month.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })}
            </Text>
            {arrow('›', 'Next month', 1)}
          </View>
          <View style={{ flexDirection: 'row' }}>
            {WEEKDAYS.map((d) => (
              <Text key={d} style={{ flex: 1, textAlign: 'center', color: c.textSecondary, fontSize: 12, fontWeight: '600' }}>
                {d}
              </Text>
            ))}
          </View>
          {Array.from({ length: cells.length / 7 }, (_, week) => (
            <View key={week} style={{ flexDirection: 'row' }}>
              {cells.slice(week * 7, week * 7 + 7).map((date, i) => {
                if (!date) return <View key={i} style={{ flex: 1, height: 44 }} />;
                const iso = localIsoDate(date);
                const chosen = iso === value;
                const past = iso < today;
                return (
                  <Pressable
                    key={i}
                    accessibilityRole="button"
                    accessibilityLabel={date.toLocaleDateString('en-PH', long)}
                    accessibilityState={{ selected: chosen, disabled: past }}
                    disabled={past}
                    onPress={() => {
                      setOpen(false);
                      if (!chosen) onChange(iso);
                    }}
                    style={({ pressed }) => ({
                      flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.sm,
                      borderWidth: 1, borderColor: iso === today ? c.primary : 'transparent',
                      backgroundColor: chosen ? c.primary : pressed ? c.backgroundSelected : 'transparent',
                    })}>
                    <Text
                      style={{
                        color: chosen ? c.primaryText : past ? c.textSecondary : c.text,
                        opacity: past && !chosen ? 0.45 : 1,
                        fontSize: 15,
                        fontWeight: chosen ? '700' : '500',
                      }}>
                      {date.getDate()}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * − 6:30 PM + in 15-minute steps. The time in the middle can also be typed; it's taken when the field
 * is left, on Enter, or when the stepper closes.
 */
export function TimeStepper({
  value,
  onChange,
  step = 15,
  label = 'Start time',
  live,
}: {
  value: string;
  onChange: (hhmm: string) => void;
  step?: number;
  /** What the time is, for screen readers. */
  label?: string;
  /** Takes each readable time while it's typed. Only for forms that save nothing yet. */
  live?: boolean;
}) {
  const c = useTheme();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  /**
   * What's in the field while it's being typed in; null shows the value. It starts empty, with the
   * time as a placeholder: selecting the old text instead doesn't survive a second click on web.
   */
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const typed = useRef<string | null>(null);
  /** The time when the field was entered: it decides AM or PM when neither is typed. */
  const before = useRef(value);

  const stopTyping = () => {
    typed.current = null;
    setText(null);
  };
  const commit = () => {
    const entry = typed.current;
    stopTyping();
    // Nothing typed, or typed and erased: keep the time.
    if (!entry?.trim()) return;
    const time = parseTime(entry, before.current);
    setError(time ? undefined : 'Type a time like 7:30 PM or 19:30.');
    if (time && time !== value) onChange(time);
  };
  // Closing a panel on a phone removes the field without leaving it first.
  const commitLatest = useRef(commit);
  useEffect(() => {
    commitLatest.current = commit;
  });
  useEffect(() => () => commitLatest.current(), []);

  const button = (symbol: string, delta: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={delta < 0 ? `${step} minutes earlier` : `${step} minutes later`}
      onPress={() => {
        // Steps from what's typed, if it hasn't been taken yet.
        const from = (typed.current !== null && parseTime(typed.current, before.current)) || value;
        stopTyping();
        setError(undefined);
        input.current?.blur();
        onChange(addMinutes(from, delta));
      }}
      style={({ pressed }) => ({
        width: 44, height: 44, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
        backgroundColor: c.backgroundElement, borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.7 : 1,
      })}>
      <Text style={{ color: c.text, fontSize: 22, fontWeight: '700' }}>{symbol}</Text>
    </Pressable>
  );

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
      {button('−', -step)}
      <TextInput
        ref={input}
        value={text ?? formatTime(value)}
        placeholder={formatTime(value)}
        placeholderTextColor={c.textSecondary}
        onChangeText={(next) => {
          typed.current = next;
          setText(next);
          const time = live ? parseTime(next, before.current) : null;
          if (time) onChange(time);
        }}
        onFocus={() => {
          before.current = value;
          setText('');
          setError(undefined);
        }}
        onBlur={commit}
        onSubmitEditing={commit}
        accessibilityLabel={label}
        accessibilityHint="Type a time like 7:30 PM, or use the buttons"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="done"
        maxLength={10}
        style={{
          width: 132, minHeight: 44, padding: 0, textAlign: 'center', color: c.text, fontSize: 20, fontWeight: '800',
          borderRadius: Radius.md, borderWidth: 1, borderColor: error ? c.danger : c.border,
          backgroundColor: c.backgroundElement,
        }}
      />
      {button('+', step)}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

/** − 4 people + for how many are going. */
export function PeopleStepper({ value, onChange, max }: { value: number; onChange: (n: number) => void; max: number }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
      <Chip label="−" accessibilityLabel="One person fewer" onPress={() => onChange(Math.max(1, value - 1))} />
      <Text accessibilityLiveRegion="polite" style={{ color: c.text, fontWeight: '700', minWidth: 90, textAlign: 'center' }}>
        {value === 1 ? '1 person' : `${value} people`}
      </Text>
      <Chip label="+" accessibilityLabel="One person more" onPress={() => onChange(Math.min(max, value + 1))} />
    </View>
  );
}

/** − 1h 30m + for stop length. */
export function DurationStepper({ value, onChange }: { value: number; onChange: (min: number) => void }) {
  const c = useTheme();
  const label = value >= 60 ? `${Math.floor(value / 60)}h${value % 60 ? ` ${value % 60}m` : ''}` : `${value} min`;
  const button = (symbol: string, name: string, next: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      onPress={() => onChange(next)}
      style={({ pressed }) => ({
        width: 44, height: 44, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
        backgroundColor: c.backgroundElement, borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.7 : 1,
      })}>
      <Text style={{ color: c.text, fontSize: 22, fontWeight: '700' }}>{symbol}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
      {button('−', '15 minutes shorter', Math.max(15, value - 15))}
      <Text accessibilityLiveRegion="polite" style={{ width: 132, textAlign: 'center', color: c.text, fontSize: 20, fontWeight: '800' }}>
        {label}
      </Text>
      {button('+', '15 minutes longer', Math.min(720, value + 15))}
    </View>
  );
}
