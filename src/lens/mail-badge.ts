import type { DynamicScreen } from './tabs/DynamicScreenTab.vue';

const isMailNotification = (cells: unknown[]) =>
    cells[0] === 'Notification' && String(cells[2] ?? '').startsWith('mail → ');

const mailNotificationsOf = (screen: DynamicScreen) =>
    screen.id !== 'notifications'
        ? 0
        : screen.blocks.reduce(
              (total, block) =>
                  total +
                  (block.kind === 'table' ? block.rows.filter((row) => isMailNotification(row.cells)).length : 0),
              0
          );

export const mailBadgeCount = (emails: number, screens: DynamicScreen[]): number =>
    emails + screens.reduce((total, screen) => total + Math.max(0, screen.count - mailNotificationsOf(screen)), 0);
