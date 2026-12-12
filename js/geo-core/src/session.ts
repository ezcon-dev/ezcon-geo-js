/** Phiên gợi ý hết hạn sau 3 phút kể từ lúc mở (**TẠM**, docs/SDK.md). */
export const SESSION_TTL_MS = 3 * 60 * 1000;

interface Session {
  id: string;
  startedAt: number;
}

/**
 * Phiên gợi ý tự quản: mở ở lần gợi ý đầu tiên, dùng lại cho các lần gõ tiếp,
 * đóng khi gọi chi tiết địa điểm hoặc khi quá 3 phút.
 */
export class SessionManager {
  private current: Session | null = null;

  constructor(
    private readonly now: () => number,
    private readonly generate: () => string,
  ) {}

  private active(): Session | null {
    const s = this.current;
    if (s !== null && this.now() - s.startedAt >= SESSION_TTL_MS) {
      this.current = null;
      return null;
    }
    return s;
  }

  /** Mã phiên cho một lần gợi ý: dùng lại phiên đang mở hoặc mở phiên mới. */
  forAutocomplete(): string {
    return (this.active() ?? this.start()).id;
  }

  /** Mã phiên cho lần gọi chi tiết địa điểm, rồi đóng phiên. `undefined` nếu không có phiên đang mở. */
  takeForPlace(): string | undefined {
    const s = this.active();
    this.current = null;
    return s?.id;
  }

  /** Đóng phiên nếu đúng mã đang mở (khi app tự truyền `session`). */
  closeIfCurrent(id: string): void {
    if (this.current?.id === id) this.current = null;
  }

  /** Mở phiên mới, bỏ phiên cũ. */
  start(): Session {
    this.current = { id: this.generate(), startedAt: this.now() };
    return this.current;
  }
}
