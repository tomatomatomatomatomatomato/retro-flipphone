import { useState } from 'react'
import { useAuth } from './auth/useAuth'
import { EggGame } from './components/EggGame'
import { useCredits } from './auth/useCredits'
import { CreditCenter } from './components/CreditCenter'
import { usePhoneImages } from './auth/usePhoneImages'
import { usePhoneStorage } from './auth/usePhoneStorage'
import { AuthControls, UserInfoPanel } from './components/UserInfoPanel'
import { PhonePreview } from './components/PhonePreview'
import { phoneFinish, selectablePhoneModels } from './domain/phoneModels'
import metalThumbnail from './assets/model-metal.png'
import glossThumbnail from './assets/model-gloss.png'
import sliderThumbnail from './assets/model-slider.png'
import antennaThumbnail from './assets/model-antenna.png'
import { PhoneImagePicker } from './components/PhoneImagePicker'
import { WallpaperControls } from './components/WallpaperControls'
import { customStickerId, stickerImageId } from './domain/phoneImages'
import { MessageCenter } from './components/MessageCenter'
import {
  directions,
  directionNames,
  stickerSize,
  switchPhoneModel,
  type Direction,
  type PhoneDecoration,
  type StickerPlacement,
} from './domain/phone'
import {
  catalog,
  createSticker,
  moveSticker,
} from './services/phoneCustomizeService'
import './App.css'

type Tool = 'color' | 'sticker' | 'wallpaper'
const modelThumbnails: Record<string, string> = {
  metal: metalThumbnail, gloss: glossThumbnail, slider: sliderThumbnail, antenna: antennaThumbnail,
}
type Page = 'home' | 'customize' | 'messages' | 'credits' | 'game'
function App() {
  const auth = useAuth()
  const [page, setPage] = useState<Page>('home')
  const accountId = auth.user ? auth.accountId : undefined
  const workspaceKey = accountId ?? (auth.signedIn ? 'pending' : 'guest')
  return <Workspace key={workspaceKey} {...{ auth, accountId, page, setPage }} />
}

function Workspace({ auth, accountId, page, setPage }: {
  auth: ReturnType<typeof useAuth>
  accountId: string | undefined
  page: Page
  setPage: (page: Page) => void
}) {
  const storage = usePhoneStorage(accountId, auth.signedIn)
  const credits = useCredits(auth.user?.userNumber, page)
  const user = auth.user && { ...auth.user, creditBalance: credits.summary?.balance ?? auth.user.creditBalance }
  const library = usePhoneImages(accountId)
  const { decoration: phone, savedAt, dirty } = storage
  const imageUrls = new Map<string, string>()
  for (const { id, url } of library.images) if (url) imageUrls.set(id, url)
  const usedImages = new Set<string>()
  for (const model of [phone, ...Object.values(phone.otherModels ?? {})]) {
    if (model.customWallpaper) usedImages.add(model.customWallpaper.assetId)
    for (const sticker of model.stickers) {
      const id = stickerImageId(sticker.catalogId)
      if (id) usedImages.add(id)
    }
  }
  const notice = auth.signedIn && !accountId ? auth.message : storage.notice
  const [direction, setDirection] = useState<Direction>('front')
  const [tool, setTool] = useState<Tool>('color')
  const [zoom, setZoom] = useState(90)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const editing = page === 'customize'
  const canEdit = storage.status === 'ready'
  const selected = phone.stickers.find((sticker) => sticker.id === selectedId)
  const design = catalog.designs.find((item) => item.id === phone.designId)!
  function updatePhone(
    next: PhoneDecoration | ((previous: PhoneDecoration) => PhoneDecoration),
  ) {
    storage.update(next)
  }
  function removeSticker(id: string) {
    updatePhone((previous) => ({
      ...previous,
      stickers: previous.stickers.filter((sticker) => sticker.id !== id),
    }))
    setSelectedId(null)
  }
  function adjustSticker(id: string, value: Partial<Pick<StickerPlacement, 'rotation' | 'size'>>) {
    updatePhone((previous) => ({
      ...previous,
      stickers: previous.stickers.map((sticker) => sticker.id === id ? { ...sticker, ...value } : sticker),
    }))
  }
  function addSticker(catalogId: string) {
    if (phone.stickers.length >= 100) return
    const sticker = createSticker(catalogId, direction)
    // Start on visible enamel, clear of the display and rear camera.
    if (phone.designId === 'slider' || phone.designId === 'antenna') {
      if (direction === 'front') Object.assign(sticker, { x: 19, y: 0 })
      if (direction === 'back') sticker.y = 68
    }
    updatePhone((previous) => ({ ...previous, stickers: [...previous.stickers, sticker] }))
    setSelectedId(sticker.id)
  }
  function setWallpaper(customWallpaper: PhoneDecoration['customWallpaper']) {
    updatePhone((previous) => ({ ...previous, customWallpaper }))
  }
  function preview(gameScreen?: React.ReactNode) {
    return <PhonePreview
      phone={phone}
      imageUrls={imageUrls}
      direction={gameScreen ? 'front' : direction}
      zoom={gameScreen ? 124 : zoom}
      gameScreen={gameScreen}
      editable={editing && canEdit}
      selectedId={selectedId}
      onSelect={setSelectedId}
      onMove={(id, x, y) => updatePhone(previous => moveSticker(previous, id, x, y))}
      onDelete={removeSticker}
      onAdjust={adjustSticker}
    />
  }
  function navigate(next: Page) {
    setPage(next)
    setSelectedId(null)
    if (next === 'home') setDirection('front')
  }
  function beforeLogin() {
    return !dirty || storage.saveGuest(true)
  }
  async function save() {
    if (!canEdit) return
    const saved = accountId ? await storage.saveToAccount(phone) : storage.saveGuest()
    if (saved) navigate('home')
  }
  return (
    <div className="site-shell">
      <header className="site-header">
        <h1>레트로 폴더폰 꾸미기</h1>
        <div className="header-account">
          {editing && auth.user && (
            <span className="header-user">
              내 번호 {auth.user.userNumber} · {user?.creditBalance}알
            </span>
          )}
          <AuthControls auth={auth} dirty={dirty} beforeLogin={beforeLogin} />
        </div>
      </header>
      <div className="site-layout">
        <aside className="sidebar">
          <div className="menu-title">주 메뉴</div>
          <nav aria-label="주 메뉴">
            <button
              className={page === 'home' ? 'active' : ''}
              aria-current={page === 'home' ? 'page' : undefined}
              onClick={() => navigate('home')}
            >
              <span aria-hidden="true">⌂</span>홈
            </button>
            <button
              className={page === 'messages' ? 'active' : ''}
              aria-current={page === 'messages' ? 'page' : undefined}
              onClick={() => navigate('messages')}
            >
              <span aria-hidden="true">✉</span>문자함
            </button>
            <button
              className={editing ? 'active' : ''}
              aria-current={editing ? 'page' : undefined}
              onClick={() => navigate('customize')}
            >
              <span aria-hidden="true">▣</span>폰꾸미기
            </button>
            <button className={page === 'credits' ? 'active' : ''}
              aria-current={page === 'credits' ? 'page' : undefined} onClick={() => navigate('credits')}>
              <span aria-hidden="true">○</span>알 관리
            </button>
            <button className={page === 'game' ? 'active' : ''}
              aria-current={page === 'game' ? 'page' : undefined} onClick={() => navigate('game')}>
              <span aria-hidden="true">♧</span>미니게임
            </button>
          </nav>
        </aside>
        {page === 'game' ? (
          <EggGame number={user?.userNumber} model={design.name} renderPhone={preview} exit={() => navigate('home')} />
        ) : page === 'credits' ? (
          <main aria-label="알 관리">
            {user ? <CreditCenter number={user.userNumber} credits={credits} />
              : <section className="panel message-center">
                  <div className="panel-heading"><h3>알 관리</h3></div>
                  <p className="message-content" role="status">Google 로그인 후 알을 관리할 수 있습니다.</p>
                </section>}
          </main>
        ) : page === 'messages' ? (
          <main aria-label="문자함">
            {auth.user ? (
              <MessageCenter key={auth.user.userNumber} userNumber={auth.user.userNumber} credits={credits} />
            ) : (
              <section className="panel message-center">
                <div className="panel-heading"><h3>문자함</h3></div>
                <p className="message-content" role="status">{auth.message}</p>
              </section>
            )}
          </main>
        ) : <main aria-label={editing ? '폰꾸미기' : '홈'}>
          <div className="workspace">
            <section className="panel preview-panel" aria-label="폰 미리보기">
              <div className="panel-heading">
                <h3>폰 미리보기</h3>
                <span>{design.name}</span>
              </div>
              <div className="direction-controls" aria-label="폰 방향">
                {directions.map((value) => (
                  <button
                    key={value}
                    aria-pressed={direction === value}
                    onClick={() => {
                      setDirection(value)
                      setSelectedId(null)
                    }}
                  >
                    {directionNames[value]}
                  </button>
                ))}
              </div>
              {preview()}
              {!editing && library.error && usedImages.size > 0 && (
                <p role="alert">{library.error} <button type="button" disabled={library.loading} onClick={library.retry}>다시 불러오기</button></p>
              )}
              <div className="preview-bottom">
                <span>미리보기 크기</span>
                <div className="zoom-controls">
                  <button
                    aria-label="축소"
                    disabled={zoom <= 60}
                    onClick={() => setZoom((value) => value - 10)}
                  >
                    −
                  </button>
                  <output aria-label="확대 비율">{zoom}%</output>
                  <button
                    aria-label="확대"
                    disabled={zoom >= 110}
                    onClick={() => setZoom((value) => value + 10)}
                  >
                    +
                  </button>
                </div>
              </div>
            </section>
            {editing ? (
              <section className="panel editor-panel">
                <div className="panel-heading">
                  <h3>꾸미기 도구</h3>
                </div>
                <fieldset className="phone-editor-fields" disabled={!canEdit}>
                <div className="editor-content">
                  <h4>
                    디자인 선택
                  </h4>
                  <div className="design-grid">
                    {selectablePhoneModels.map((item) => (
                      <button
                        key={item.id}
                        aria-pressed={phone.designId === item.id}
                        onClick={() => {
                          if (phone.designId === item.id) return
                          setSelectedId(null)
                          updatePhone((current) => switchPhoneModel(current, item.id))
                        }}
                      >
                        <img className="model-thumbnail" src={modelThumbnails[item.id]} alt="" />
                        <b>{item.name}</b>
                        <small>{item.description}</small>
                      </button>
                    ))}
                  </div>
                  {!selectablePhoneModels.some(({ id }) => id === phone.designId) && (
                    <p className="fine-print">저장된 {design.name}을 보고 있습니다. 모델을 바꾼 뒤 저장해도 기존 꾸미기는 보존됩니다.</p>
                  )}
                  <h4>
                    색상 · 스티커 · 배경화면
                  </h4>
                  <div className="tool-tabs" aria-label="꾸미기 도구">
                    {(
                      [
                        ['color', '색상'],
                        ['sticker', '스티커'],
                        ['wallpaper', '배경화면'],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        aria-pressed={tool === value}
                        onClick={() => setTool(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="tool-content">
                    {tool === 'color' && (
                      <>
                        <p className="tool-description">
                          폰의 바디 색상을 선택해 주세요.
                        </p>
                        <div className="color-grid">
                          {catalog.colors.map((item) => (
                            <button
                              key={item.id}
                              aria-label={item.name}
                              aria-pressed={phone.colorId === item.id}
                              onClick={() =>
                                updatePhone({ ...phone, colorId: item.id })
                              }
                            >
                              <span style={{ background: phoneFinish(phone.designId, item) }}>
                                {phone.colorId === item.id ? '✓' : ''}
                              </span>
                              {item.name}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                    {tool === 'wallpaper' && (
                      <>
                        <p className="tool-description">
                          배경화면은 앞면의 화면에 적용됩니다.
                        </p>
                        <div className="wallpaper-grid">
                          {catalog.wallpapers.map((item) => (
                            <button
                              key={item.id}
                              aria-pressed={!phone.customWallpaper && phone.wallpaperId === item.id}
                              onClick={() => {
                                updatePhone({ ...phone, wallpaperId: item.id, customWallpaper: undefined })
                                setDirection('front')
                                setSelectedId(null)
                              }}
                            >
                              <span
                                className={`wallpaper-sample wallpaper-${item.id}`}
                              />
                              {item.name}
                            </button>
                          ))}
                        </div>
                        <PhoneImagePicker key="wallpaper" kind="wallpaper" signedIn={!!accountId} library={library}
                          usedImages={usedImages} selected={phone.customWallpaper?.assetId} onChoose={(assetId) => {
                            setWallpaper({ assetId, fit: 'cover', zoom: 100, x: 0, y: 0 })
                            setDirection('front')
                            setSelectedId(null)
                          }} />
                        {phone.customWallpaper && <WallpaperControls wallpaper={phone.customWallpaper} onChange={setWallpaper} />}
                      </>
                    )}
                    {tool === 'sticker' && (
                      <>
                        <p className="tool-description">
                          {direction === 'left' || direction === 'right'
                            ? `${directionNames[direction]} 측면 테두리에 붙습니다.`
                            : `선택하면 ${directionNames[direction]}에 붙습니다.`}
                        </p>
                        <div className="sticker-grid">
                          {catalog.stickers.map((item) => (
                            <button
                              key={item.id}
                              disabled={phone.stickers.length >= 100}
                              aria-label={`${item.name} 스티커 추가`}
                              onClick={() => addSticker(item.id)}
                            >
                              <span style={{ color: item.color }}>
                                {item.glyph}
                              </span>
                              <small>{item.name}</small>
                            </button>
                          ))}
                        </div>
                        <PhoneImagePicker key="sticker" kind="sticker" signedIn={!!accountId} library={library}
                          usedImages={usedImages} disableSelection={phone.stickers.length >= 100}
                          onChoose={(id) => addSticker(customStickerId(id))} />
                        <p className="fine-print">
                          전체 {phone.stickers.length}/100개
                        </p>
                      </>
                    )}
                  </div>
                  <div className="placement-tools">
                    <h4>
                      스티커 배치
                    </h4>
                    {selected ? (
                      <>
                        <div className="selected-row">
                          <b>
                            {
                              catalog.stickers.find(
                                (item) => item.id === selected.catalogId,
                              )?.name ?? '개인 이미지'
                            }{' '}
                            선택됨
                          </b>
                          <button
                            className="delete-button"
                            onClick={() => removeSticker(selected.id)}
                          >
                            선택 삭제
                          </button>
                        </div>
                        <label className="rotation-label">
                          회전{' '}
                          <input
                            type="range"
                            min="-180"
                            max="180"
                            step="1"
                            value={selected.rotation}
                            onChange={(event) => adjustSticker(selected.id, { rotation: event.target.valueAsNumber })}
                          />
                          <output>{selected.rotation}°</output>
                        </label>
                        <div className="sticker-angle-buttons" aria-label="기본 회전 각도">
                          {[0, 90, -90, 180].map((rotation) => (
                            <button type="button" key={rotation} onClick={() => adjustSticker(selected.id, { rotation })}>{rotation}°</button>
                          ))}
                        </div>
                        <label className="rotation-label">
                          크기
                          <input
                            type="range"
                            min={stickerSize.min}
                            max={stickerSize.max}
                            step="5"
                            value={selected.size ?? stickerSize.default}
                            onChange={(event) => adjustSticker(selected.id, { size: event.target.valueAsNumber })}
                          />
                          <output>{selected.size ?? stickerSize.default}%</output>
                        </label>
                      </>
                    ) : (
                      <p className="tool-description">
                        미리보기의 스티커를 선택하면 수정할 수 있어요.
                      </p>
                    )}
                    <p className="fine-print">
                      스티커에 초점을 두고 방향키로 이동 · Delete로 삭제
                    </p>
                  </div>
                </div>
                </fieldset>
                <div className="editor-actions">
                  <button onClick={() => navigate('home')}>메인으로</button>
                  <button className="primary" disabled={!canEdit || (!!accountId && !dirty)} onClick={() => void save()}>
                    {auth.signedIn ? '계정에 저장' : '임시 저장하기'}
                  </button>
                </div>
              </section>
            ) : (
              <div className="home-panels">
                <UserInfoPanel user={user} />
                <section className="panel">
                  <div className="panel-heading">
                    <h3>내 폰 꾸미기</h3>
                    <span>{auth.signedIn ? '계정 보관' : '브라우저 보관'}</span>
                  </div>
                  <div className="home-decoration">
                    <span
                      className={`mini-phone mini-${phone.designId}`}
                      aria-hidden="true"
                    >
                      <i />
                      <i />
                    </span>
                    <div>
                      <h4>{design.name}</h4>
                      <p>
                        {
                          catalog.colors.find(
                            (item) => item.id === phone.colorId,
                          )!.name
                        }{' '}
                        ·{' '}
                        {
                          phone.customWallpaper ? '개인 배경화면' : catalog.wallpapers.find(
                            (item) => item.id === phone.wallpaperId,
                          )!.name
                        }
                      </p>
                      <p>스티커 {phone.stickers.length}개</p>
                    </div>
                  </div>
                  <div className="save-info">
                    <span>
                      {dirty
                        ? '저장하지 않은 변경 사항이 있습니다.'
                        : auth.signedIn
                          ? (savedAt ? '계정에 저장한 폰을 보고 있습니다.' : '계정 저장본이 아직 표시되지 않았습니다.')
                          : savedAt
                          ? '임시 저장한 폰을 보고 있습니다.'
                          : '아직 임시 저장한 폰이 없습니다.'}
                    </span>
                    {savedAt && (
                      <time dateTime={savedAt}>
                        최근 저장 {new Date(savedAt).toLocaleString('ko-KR')}
                      </time>
                    )}
                  </div>
                  <div className="home-actions">
                    <button
                      className="primary"
                      onClick={() => navigate('customize')}
                    >
                      폰꾸미기 시작
                    </button>
                  </div>
                </section>
              </div>
            )}
          </div>
          <div className="status-line" role="status">
            <span aria-hidden="true">ⓘ</span>
            {notice}
          </div>
          {storage.canImport && (
            <div className="home-actions">
              <button onClick={storage.importGuest}>이 브라우저 초안을 계정에 가져오기</button>
            </div>
          )}
          {accountId && (storage.status === 'loadError' || storage.status === 'conflict') && (
            <div className="home-actions">
              <button onClick={storage.reloadAccount}>계정 꾸미기 다시 불러오기</button>
            </div>
          )}
        </main>}
      </div>
    </div>
  )
}

export default App
