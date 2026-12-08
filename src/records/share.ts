/** 텍스트 파일 공유: 앱이면 안드로이드 공유 시트, 웹이면 공유 API 또는 다운로드 */
import { registerPlugin } from '@capacitor/core';
import { isNative } from '../native';

const Sharer = registerPlugin<{ shareFile(o: { name: string; text: string }): Promise<void> }>('WebPanel');

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function shareText(name: string, text: string): Promise<'shared' | 'downloaded'> {
  if (isNative) {
    try {
      await Sharer.shareFile({ name, text });
      return 'shared';
    } catch {
      /* 예전 앱: 아래로 */
    }
  }
  const file = new File([text], name, { type: 'text/plain' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'shared';
    }
  }
  download(name, text);
  return 'downloaded';
}
