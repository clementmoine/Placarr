"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import { subscribeCollectionEvents } from "./subscribeCollectionEvents";

const Connected = createContext(false);
export function useCollectionEventsConnected(): boolean {
  return useContext(Connected);
}

export function CollectionEventsProvider({
  children,
}: {
  children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const { data: session, status } = useSession();
  const userId =
    status === "authenticated" && session.user.role !== "guest"
      ? session.user.id
      : undefined;
  const [connectedUser, setConnectedUser] = useState<string>();

  useEffect(() => {
    if (!userId || typeof EventSource === "undefined") return;
    return subscribeCollectionEvents(queryClient, (connected) =>
      setConnectedUser(connected ? userId : undefined),
    );
  }, [queryClient, userId]);

  return (
    <Connected.Provider value={Boolean(userId && userId === connectedUser)}>
      {children}
    </Connected.Provider>
  );
}
