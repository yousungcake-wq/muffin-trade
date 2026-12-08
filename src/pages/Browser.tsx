import { PageHead } from './Games';
import { I } from '../components/Icons';

/** 브라우저: 안드로이드 앱에서 인앱 브라우저(영상 PIP + 게임)로 쓸 자리. 웹에서는 안내만 */
export function BrowserPage() {
  return (
    <div className="page-wide lobby">
      <PageHead title="브라우저" back={false} />
      <section className="card browser-soon">
        <div className="bs-icon">
          <I.Globe size={36} />
        </div>
        <b>앱 전용 기능으로 준비 중이에요</b>
        <p className="muted">
          안드로이드 앱에서 좋아하는 영상 사이트를 열어 두고, 영상은 작은 창으로 띄운 채 게임을 할 수 있게 만들 예정이에요.
        </p>
        <ul className="bs-list">
          <li>영상 창 확대·축소·이동, 화면 밖으로 밀어 두기</li>
          <li>다음 영상 자동 재생</li>
          <li>광고·링크 납치 차단</li>
        </ul>
      </section>
    </div>
  );
}
