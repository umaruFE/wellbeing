import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import apiService from '../../utils/apiService';

const catalogs = { image: 'ppt-images', audio: 'audio-assets', video: 'videos' };

export async function getTeachingMaterials(kind, limit = 100, signal) {
  const [own, shared] = await Promise.all([
    apiService.get('/api/teaching-assets/' + kind, { signal }),
    apiService.get('/api/' + catalogs[kind] + '?limit=' + limit, { signal }),
  ]);
  return { data: [...own.data, ...shared.data] };
}

export function saveTeachingMaterial(kind, body) {
  return apiService.post('/api/teaching-assets/' + kind, body);
}

export function useMaterialDeepLink(assets, showPreview, loading) {
  const [query, setQuery] = useSearchParams();
  const id = query.get('work');
  useEffect(() => {
    if (!id || loading) return;
    const asset = assets.find((item) => String(item.raw?.workId) === id);
    if (asset) showPreview(asset);
  }, [assets, id, loading, showPreview]);
  return {
    missing: Boolean(id && !loading && !assets.some((item) => String(item.raw?.workId) === id)),
    close() {
      showPreview(null);
      if (id) {
        const next = new URLSearchParams(query);
        next.delete('work');
        setQuery(next, { replace: true });
      }
    },
  };
}
