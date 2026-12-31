import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import type { Locale } from "@/lib/types";
import { useAuth } from "@/stores/auth";
import { useUi } from "@/stores/ui";
import { toast } from "@/stores/toast";
import { applyTheme, type ThemeMode } from "@/design-system/tokens";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select } from "@/components/ui/Input";
import { Card } from "@/components/ui/primitives";
import { initials } from "@/lib/utils";
import { useT, setLocale as applyLocale, localizedError } from "@/i18n";

const THEME_OPTIONS: { value: ThemeMode; label: "settings.theme.dark" | "settings.theme.light" | "settings.theme.system" }[] = [
  { value: "dark", label: "settings.theme.dark" },
  { value: "light", label: "settings.theme.light" },
  { value: "system", label: "settings.theme.system" },
];

export function ProfileSection() {
  const user = useAuth((s) => s.user);
  const t = useT();
  const [name, setName] = useState(user?.name ?? "");
  const [locale, setLocale] = useState<Locale>(user?.locale ?? "fa");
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

  /* switching language here applies immediately (direction, chrome, messages);
     it is persisted with the rest of the profile on save */
  const onLocaleChange = (next: Locale) => {
    setLocale(next);
    applyLocale(next);
  };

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
      toast("success", t("settings.profile.saved"), t("settings.profile.savedBody"));
    } catch (e) {
      toast("error", t("settings.profile.saveFailed"), localizedError(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label>{t("settings.profile.displayName")}</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <Label hint={t("settings.profile.localeHint")}>{t("settings.profile.locale")}</Label>
          <Select value={locale} onChange={(e) => onLocaleChange(e.target.value as Locale)}>
            <option value="en">English</option>
            <option value="fa">فارسی</option>
          </Select>
        </div>
        <div>
          <Label>{t("settings.profile.theme")}</Label>
          <Select value={theme} onChange={(e) => onThemeChange(e.target.value as ThemeMode)}>
            {THEME_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{t(opt.label)}</option>
            ))}
          </Select>
        </div>
        <div>
          <Label hint={t("settings.profile.avatarHint")}>{t("settings.profile.avatar")}</Label>
          <div className="flex items-center gap-3">
            <Input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              aria-label={t("settings.profile.avatar")}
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
        <p className="text-2xs text-ink-muted">{t("settings.profile.applyNote")}</p>
        <Button icon={<Save className="size-4" />} loading={saving} onClick={() => void save()}>
          {t("settings.profile.save")}
        </Button>
      </div>
    </Card>
  );
}
