import type { HabitGoalUnit, ReaderTheme, UserSettings } from '../types/domain';
import { getSupabaseClient } from './supabase';
import { getStoredTheme } from './theme';

interface UserSettingsRow {
  user_id: string;
  theme: ReaderTheme;
  sound_enabled: boolean;
  sound_volume: number;
  daily_goal_unit: HabitGoalUnit;
  daily_goal_target: number;
  speech_rate: number;
  speech_voice_uri: string | null;
  updated_at: string;
}

export function createDefaultUserSettings(userId: string): UserSettings {
  return {
    userId,
    theme: getStoredTheme(),
    soundEnabled: true,
    soundVolume: 0.5,
    dailyGoalUnit: 'minutes',
    dailyGoalTarget: 20,
    speechRate: 1.0,
    speechVoiceUri: null,
    updatedAt: new Date().toISOString(),
  };
}

function mapSettingsRow(row: UserSettingsRow): UserSettings {
  return {
    userId: row.user_id,
    theme: row.theme,
    soundEnabled: row.sound_enabled,
    soundVolume: Number(row.sound_volume),
    dailyGoalUnit: row.daily_goal_unit,
    dailyGoalTarget: Number(row.daily_goal_target),
    speechRate: Number(row.speech_rate),
    speechVoiceUri: row.speech_voice_uri,
    updatedAt: row.updated_at,
  };
}

export async function fetchUserSettings(userId: string): Promise<UserSettings> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('user_settings')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Could not load user settings: ${error.message}`);
  }

  if (!data) {
    return createDefaultUserSettings(userId);
  }

  return mapSettingsRow(data as UserSettingsRow);
}

export async function saveUserSettings(settings: UserSettings): Promise<UserSettings> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('user_settings')
    .upsert(
      {
        user_id: settings.userId,
        theme: settings.theme,
        sound_enabled: settings.soundEnabled,
        sound_volume: Number(settings.soundVolume.toFixed(2)),
        daily_goal_unit: settings.dailyGoalUnit,
        daily_goal_target: settings.dailyGoalTarget,
        speech_rate: Number(settings.speechRate.toFixed(2)),
        speech_voice_uri: settings.speechVoiceUri,
      },
      { onConflict: 'user_id' },
    )
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(`Could not save settings: ${error?.message ?? 'Unknown error'}`);
  }

  return mapSettingsRow(data as UserSettingsRow);
}
