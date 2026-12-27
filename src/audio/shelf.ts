/** the folders of recordings next to the page, and where on the window their scripts put them */
const SHELF = { radio: 'kseftSongs', voice: 'kseftVoices' } as const;

/**
 * Takes what the little script <folder>/<id>.js brings; null when it did not come. A script tag loads from anywhere
 * the page can sit: a web server, a plain folder and the files inside the Android app, where fetch() may not.
 */
export function fromShelf<T>(folder: keyof typeof SHELF, id: string): Promise<T | null> {
  return new Promise((resolve) => {
    const tag = document.createElement('script');
    tag.src = `${folder}/${id}.js`;
    tag.onload = tag.onerror = () => {
      tag.remove();
      const shelf = (window as unknown as Record<string, Record<string, T> | undefined>)[SHELF[folder]];
      const data = shelf?.[id] ?? null;
      if (shelf) delete shelf[id];
      resolve(data);
    };
    document.head.appendChild(tag);
  });
}
