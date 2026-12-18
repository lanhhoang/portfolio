import type { Dictionary } from "./en";

export const vi: Dictionary = {
  site: { fallbackName: "Portfolio" },
  a11y: { skip: "Chuyển đến nội dung chính", mainNav: "Chính" },
  nav: {
    work: "Dự án",
    journal: "Bài viết",
    about: "Giới thiệu",
    resume: "Hồ sơ",
    contact: "Liên hệ",
  },
  theme: { toggle: "Giao diện tối" },
  language: { label: "Ngôn ngữ", unavailable: "chưa có bằng ngôn ngữ này" },
  missing: {
    notice: "Trang này chưa có bản tiếng Việt.",
    readEnglish: "Đọc bản tiếng Anh",
  },
  notFound: {
    title: "Không tìm thấy trang",
    body: "Trang này không tồn tại hoặc đã được chuyển.",
    home: "Về trang chủ",
  },
  home: {
    getInTouch: "Liên hệ với tôi",
    alsoIn: "Bằng các ngôn ngữ khác của tôi",
    workHeading: "Dự án nổi bật",
    allWork: "Tất cả dự án",
    emptyWork: "Chưa có dự án nào bằng tiếng Việt.",
    journalHeading: "Từ các bài viết",
    allJournal: "Tất cả bài viết",
    emptyJournal: "Chưa có bài viết nào bằng tiếng Việt.",
    empty: "Chưa có nội dung nào được đăng.",
  },
  cards: { present: "nay" },
  footer: {
    rights: (year: string, name: string) => `© ${year} ${name}`,
    elsewhere: "Nơi khác",
    email: "Email",
  },
};
