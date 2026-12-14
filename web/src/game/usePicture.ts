import { useCallback, useRef, useState } from 'preact/hooks';
import * as ImgCache from '../lib/imgcache.ts';

interface PictureState {
  seq: number;
  src: string | null;
  loading: boolean;
  failed: boolean;
}

export function usePicture() {
  const [state, setState] = useState<PictureState>({ seq: 0, src: null, loading: false, failed: false });
  const current = useRef(0);

  const resolve = useCallback(async (id: string, seq: number) => {
    let src = await ImgCache.objectUrl(id).catch(() => null);
    if (!src && seq === current.current) {
      const r = await ImgCache.store(id);
      if (r.ok) src = await ImgCache.objectUrl(id).catch(() => null);
    }
    if (seq !== current.current) return;
    if (!src) {
      setState((s) => ({ ...s, failed: true }));
      return;
    }
    setState((s) => ({ ...s, src }));
  }, []);

  const begin = useCallback(() => {
    const seq = ++current.current;
    setState({ seq, src: null, loading: true, failed: false });
    return seq;
  }, []);

  const show = useCallback((id: string) => {
    const seq = begin();
    resolve(id, seq).catch(() => {
      if (seq === current.current) setState((s) => ({ ...s, failed: true }));
    });
  }, []);

  const reload = useCallback((id: string) => {
    const seq = begin();
    ImgCache.refresh(id)
      .catch(() => {})
      .then(() => resolve(id, seq))
      .catch(() => {
        if (seq === current.current) setState((s) => ({ ...s, failed: true }));
      });
  }, []);

  const clear = useCallback(() => {
    current.current++;
    setState((s) => ({ ...s, src: null }));
  }, []);

  const loaded = useCallback(() => setState((s) => ({ ...s, loading: false })), []);

  return { ...state, show, reload, clear, loaded };
}
