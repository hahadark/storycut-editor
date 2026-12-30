# 외부 의존성과 예제 출처

서버는 Python 표준 라이브러리를 사용합니다. 화면의 글꼴은 운영체제 기본 글꼴입니다. 다음 세 패키지의 배포 파일은 Git에 포함하지 않습니다. 첫 실행 시 Python이 npm 공개 레지스트리에서 버전이 고정된 원본 패키지를 받아 `.deps/`에 보관합니다. `libraries.py`에서 SHA-256을 대조하고 필요한 JS와 CSS만 메모리로 읽습니다. 패키지 설치 스크립트는 실행하지 않습니다.

| 패키지 | 용도 | 패키지에 명시된 라이선스 | 내려받은 압축 파일 안의 고지 |
| --- | --- | --- | --- |
| [vis-timeline 8.8.1](https://www.npmjs.com/package/vis-timeline/v/8.8.1) | 타임라인과 시간 눈금 | Apache-2.0 OR MIT | `package/LICENSE.md`, `package/LICENSE.Apache-2.0.txt`, `package/LICENSE.MIT.txt` |
| [SortableJS 1.15.6](https://www.npmjs.com/package/sortablejs/v/1.15.6) | 선택 목록 드래그 정렬 | MIT | `package/LICENSE` |
| [Panzoom 4.6.0](https://www.npmjs.com/package/@panzoom/panzoom/v/4.6.0) | 큰 사진 확대와 이동 | MIT | `package/MIT-License.txt` |

각 패키지의 권리와 고지는 원본 배포 파일에 유지됩니다. 위 라이선스는 해당 외부 구성요소에 적용됩니다. Storycut 소스, 문서, 예제의 라이선스는 별도로 정하지 않았습니다.

`examples/`의 풍경은 공개 예제용으로 직접 그린 기하학 도형으로 구성했습니다. Canvas로 프레임을 생성하고 FFmpeg의 libvpx-vp9 인코더로 4초 무음 WebM을 만들었습니다. `docs/`의 화면은 이 예제만 연 편집기를 캡처한 것입니다. 인코더, 브라우저, 외부 사진, 음원 또는 글꼴 파일은 배포하지 않습니다.
