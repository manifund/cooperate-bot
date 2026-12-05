"use client";

import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useCallback } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

export type Uploaded = { storageId: Id<"_storage">; url: string };

export const MAX_IMAGE_MB = 10;

// The image files in a paste or drop, if any.
export function imageFiles(data: DataTransfer | null): File[] {
  return Array.from(data?.files ?? []).filter((f) => f.type.startsWith("image/"));
}

// Uploads an image to Convex file storage and returns its public URL. See convex/files.ts.
export function useUploadImage() {
  const uploadUrl = useMutation(api.files.uploadUrl);
  const save = useMutation(api.files.save);
  return useCallback(
    async (file: File): Promise<Uploaded> => {
      if (!file.type.startsWith("image/")) throw new Error("Only images can be uploaded.");
      if (file.size > MAX_IMAGE_MB * 1024 * 1024)
        throw new Error(`Images can be up to ${MAX_IMAGE_MB} MB.`);
      const res = await fetch(await uploadUrl(), {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!res.ok) throw new Error("The upload failed. Try again.");
      const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };
      return await save({ storageId });
    },
    [uploadUrl, save],
  );
}

export function uploadError(e: unknown) {
  if (e instanceof ConvexError) return String(e.data);
  if (e instanceof Error) return e.message;
  return "The upload failed. Try again.";
}
