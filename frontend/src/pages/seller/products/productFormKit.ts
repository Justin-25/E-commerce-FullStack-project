import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { fileProblem, UPLOAD_RULES, uploadFile, uploadProblem } from "@/seller/uploads";
import { MAX_PHOTOS, newKey, type Errors, type ProductForm } from "./productFormState";

// The Add / Edit product form's shared pieces that aren't components (ProductFormParts.tsx and ProductFormPage.tsx).

/** What every card of the form needs: the form, its messages, a way to change it, field ids, and read-only. */
export type FormKit = {
  form: ProductForm;
  errors: Errors;
  /** Changes the form and clears the messages of the fields named. */
  change: (fields: string[], next: (f: ProductForm) => ProductForm) => void;
  setErrors: Dispatch<SetStateAction<Errors>>;
  /** The element id of a field ("title", "variants.0.price"), so the first one with a problem can get the cursor. */
  id: (field: string) => string;
  disabled: boolean;
};

/** Puts the cursor on an element once React has drawn it (a new row, or the row that moved into a removed one's place). */
export const focusSoon = (...ids: string[]) =>
  requestAnimationFrame(() => {
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el && !(el as HTMLButtonElement).disabled) return el.focus();
    }
  });

/** A photo on its way to Cloudinary: shown from this device, dimmed, until it's there. */
type Upload = { key: string; url: string; name: string };

/**
 * Photos upload the moment they're chosen (a product_photo ticket each, straight to Cloudinary); the form then holds
 * their publicId until Save. Wrong files are turned away before using a ticket, each with its name and the reason.
 */
export function usePhotoUploads(change: FormKit["change"]) {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  // Previews from this device are kept until the page closes (the saved form shows Cloudinary's copies instead).
  const previews = useRef<string[]>([]);
  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const add = (files: File[], room: number) => {
    const found: string[] = [];
    const extra = files.length - room;
    if (extra > 0) found.push(`A product can have ${MAX_PHOTOS} photos, so ${extra === 1 ? "1 photo wasn't" : `${extra} photos weren't`} added.`);
    for (const file of files.slice(0, Math.max(room, 0))) {
      const problem = fileProblem(file, UPLOAD_RULES.product_photo);
      if (problem) {
        found.push(`${file.name}: ${problem}`);
        continue;
      }
      const item: Upload = { key: newKey(), url: URL.createObjectURL(file), name: file.name };
      previews.current.push(item.url);
      setUploads((u) => [...u, item]);
      uploadFile("product_photo", file)
        .then((publicId) => change(["photos"], (f) => ({ ...f, photos: [...f.photos, { key: item.key, id: null, publicId, url: item.url, alt: null }] })))
        .catch((err: unknown) => setProblems((p) => [...p, `${file.name}: ${uploadProblem(err)}`]))
        .finally(() => setUploads((u) => u.filter((x) => x.key !== item.key)));
    }
    setProblems(found);
  };

  return { uploads, problems, add };
}
export type PhotoUploads = ReturnType<typeof usePhotoUploads>;
