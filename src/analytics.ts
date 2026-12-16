const MEASUREMENT_ID = 'G-ENNZ7BV7RY'

type AppPage = 'auth' | 'today' | 'goals' | 'reports' | 'friends' | 'mypage'
type AnalyticsEvent =
  | 'sign_up'
  | 'login'
  | 'daily_record_saved'
  | 'record_photo_added'
  | 'goal_created'
  | 'goal_completed'
  | 'friend_invite_link_copied'
  | 'friend_records_viewed'
  | 'friend_record_reaction_added'
  | 'friend_record_comment_added'
  | 'custom_record_category_created'
  | 'custom_record_saved'
  | 'report_viewed'

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
  }
}

let initialized = false
let currentPagePath = '/'
let lastPagePath: string | null = null

function callGtag(...args: unknown[]) {
  try {
    window.gtag?.(...args)
  } catch {
    console.warn('[analytics] Google Analytics event could not be queued')
  }
}

export function initializeAnalytics() {
  if (initialized || !import.meta.env.PROD || typeof window === 'undefined') return
  initialized = true

  window.dataLayer = window.dataLayer || []
  window.gtag = (...args: unknown[]) => window.dataLayer?.push(args)
  let referrerOrigin = ''
  try {
    if (document.referrer) referrerOrigin = new URL(document.referrer).origin
  } catch {
    console.warn('[analytics] Referrer could not be sanitized')
  }

  callGtag('js', new Date())
  callGtag('config', MEASUREMENT_ID, {
    send_page_view: false,
    anonymize_ip: true,
    page_location: `${window.location.origin}/`,
    page_path: '/',
    page_referrer: referrerOrigin,
    page_title: 'DayUp',
  })

  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`
  script.onerror = () => console.warn('[analytics] Google Analytics script failed to load')
  document.head.appendChild(script)
}

export function trackPageView(page: AppPage) {
  if (!initialized) return

  const pagePath = `/${page}`
  if (pagePath === lastPagePath) return

  lastPagePath = pagePath
  currentPagePath = pagePath
  callGtag('event', 'page_view', {
    page_location: `${window.location.origin}${pagePath}`,
    page_path: pagePath,
    page_referrer: '',
    page_title: 'DayUp',
  })
}

export function trackEvent(event: AnalyticsEvent) {
  if (!initialized) return

  callGtag('event', event, {
    page_location: `${window.location.origin}${currentPagePath}`,
    page_path: currentPagePath,
    page_referrer: '',
    page_title: 'DayUp',
  })
}
