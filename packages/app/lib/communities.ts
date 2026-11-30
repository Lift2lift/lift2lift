import { Platform, Share } from 'react-native';

export { cleanCode, COMMUNITY_CODE_LENGTH, formatCode, inviteLink, inviteMessage, savePendingInvite, SIGN_UP_LINK, takePendingInvite } from './invites';

/** On iPhone this opens the share sheet; on the web it copies to the clipboard. */
export async function shareOrCopy(message: string): Promise<'shared' | 'copied' | 'failed'> {
  if (Platform.OS === 'web') {
    try {
      await navigator.clipboard.writeText(message);
      return 'copied';
    } catch {
      return 'failed';
    }
  }
  try {
    await Share.share({ message });
    return 'shared';
  } catch {
    return 'failed';
  }
}
