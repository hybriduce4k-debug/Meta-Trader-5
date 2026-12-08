import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export interface CommunityMessage {
  id: number;
  time: number;
  author: string;
  body: string;
  mine: boolean;
}

interface CommunityState {
  messages: CommunityMessage[];
  nextId: number;
  sendMessage: (body: string) => string | null;
}

const now = Date.now();
const starterMessages: CommunityMessage[] = [
  { id: 1, time: now - 7_200_000, author: 'PipLab Guide', body: 'Welcome to the local demo room. Messages here are stored on this device only.', mine: false },
  { id: 2, time: now - 3_600_000, author: 'PipLab Guide', body: 'Practice tip: compare the spread with your stop distance before placing a simulated trade.', mine: false },
];

export const useCommunityStore = create<CommunityState>()(
  persist(
    (set, get) => ({
      messages: starterMessages,
      nextId: 3,
      sendMessage: (body) => {
        const text = body.trim();
        if (!text) return 'Write a message before sending.';
        if (text.length > 400) return 'Messages must be 400 characters or fewer.';
        const state = get();
        set({
          messages: [...state.messages, { id: state.nextId, time: Date.now(), author: 'You', body: text, mine: true }],
          nextId: state.nextId + 1,
        });
        return null;
      },
    }),
    {
      name: 'piplab-community-v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ messages: state.messages, nextId: state.nextId }),
    },
  ),
);
