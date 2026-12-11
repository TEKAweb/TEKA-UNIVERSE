import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { ApiError } from "@/lib/api";
import type { Locale } from "@/lib/types";
import { useAuth } from "@/stores/auth";
import { useUi } from "@/stores/ui";
import { toast } from "@/stores/toast";
import { applyTheme, type ThemeMode } from "@/design-system/tokens";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select } from "@/components/ui/Input";
import { Card } from "@/components/ui/primitives";
import { initials } from "@/lib/utils";

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
  { value: "system", label: "System" },
];

export function ProfileSection() {
  const user = useAuth((s) => s.user);
  const [name, setName] = useState(user?.name ?? "");
  const [locale, setLocale] = useState<Locale>(user?.locale ?? "en");
  const [theme, setTheme] = useState<ThemeMode>(user?.theme ?? "dark");
  const [color, setColor] = useState(user?.avatar_color ?? "#8657FF");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setLocale(user.locale);
    setTheme(user.theme);
    setColor(user.avatar_color);
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!user) return null;

  const onThemeChange = (next: ThemeMode) => {
    setTheme(next);
    applyTheme(next); // immediate visual feedback
    useUi.getState().setThemeMode(next); // keep the shell toggle in sync
  };

  const save = async () => {
    setSaving(true);
    try {
      await useAuth.getState().setUser({
        name: name.trim() || user.name,
        locale,
        theme,
        avatar_color: color,
      });
      applyTheme(theme);
      toast("success", "Profile saved", "Your preferences were updated.");
    } catch (e) {
      toast("error", "Could not save profile", e instanceof ApiError ? e.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label>Display name</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <Label hint="used for dates and relative times">Locale</Label>
          <Select value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
            <option value="en">English</option>
            <option value="fa">فارسی (Persian)</option>
          </Select>
        </div>
        <div>
          <Label>Theme</Label>
          <Select value={theme} onChange={(e) => onThemeChange(e.target.value as ThemeMode)}>
            {THEME_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </Select>
        </div>
        <div>
          <Label hint="avatar gradient base">Avatar color</Label>
          <div className="flex items-center gap-3">
            <Input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              aria-label="Avatar color"
              className="h-10 w-14 cursor-pointer p-1"
            />
            <span className="font-mono text-xs text-ink-muted">{color}</span>
            <span
              className="ms-auto grid size-9 place-items-center rounded-full text-xs font-bold text-white"
              style={{ background: `linear-gradient(135deg, ${color}, #4B9DFF)` }}
              aria-hidden
            >
              {initials(name || user.name)}
            </span>
          </div>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-2xs text-ink-muted">Changes apply to your account immediately after saving.</p>
        <Button icon={<Save className="size-4" />} loading={saving} onClick={() => void save()}>
          Save profile
        </Button>
      </div>
    </Card>
  );
}
