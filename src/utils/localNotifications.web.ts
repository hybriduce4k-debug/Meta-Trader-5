import type { Message } from '../types';

export async function requestLocalNotificationPermission(): Promise<boolean> {
  return false;
}

export async function schedulePriceAlertNotification(_message: Message): Promise<void> {}
