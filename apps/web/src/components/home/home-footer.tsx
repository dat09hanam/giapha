'use client';

import Link from 'next/link';
import {
  BookOpen,
  Clock,
  HandHeart,
  Mail,
  MapPin,
  Phone,
  SquarePen,
  UsersRound,
} from 'lucide-react';

import { CreateFamilyLink } from '@/components/pricing/create-family-link';
import { ContactLink } from '@/components/social/contact-link';
import { useSiteContact } from '@/components/social/site-contact-provider';
import { FacebookIcon, TiktokIcon, YoutubeIcon, ZaloIcon } from '@/components/social/social-icons';
import { LogoMark } from '@/components/layout/logo-mark';
import { SITE_BRAND } from '@/lib/site-brand';
import { SITE_POLICY_LINKS, phoneHref, zaloHref } from '@/lib/site-contact';
import { displayPhone } from '@/lib/phone';

import styles from './home.module.css';

const footerValues = [
  {
    icon: UsersRound,
    title: 'Gìn giữ di sản',
    text: 'Lưu truyền thông tin dòng họ qua nhiều thế hệ',
  },
  {
    icon: BookOpen,
    title: 'Lan tỏa giá trị',
    text: 'Giáo dục truyền thống cho thế hệ trẻ',
  },
  {
    icon: HandHeart,
    title: 'Kết nối cộng đồng',
    text: 'Gắn kết các thành viên dòng họ mọi miền',
  },
];

const EXTERNAL = { target: '_blank', rel: 'noopener noreferrer' } as const;

export function HomeFooter() {
  const contact = useSiteContact();
  return (
    <footer className={styles.footer} id="lien-he">
      <section className={styles.footerCta} aria-labelledby="footer-cta-title">
        <span className={styles.footerOrnament} aria-hidden="true" />
        <h2 id="footer-cta-title">Bắt đầu hành trình gìn giữ cội nguồn</h2>
        <p>Đăng ký tạo gia phả cho dòng họ, hoặc đăng nhập để vào không gian của dòng họ bạn.</p>
        <div className={styles.footerActions}>
          <CreateFamilyLink className={styles.footerPrimary}>
            Tạo gia phả <SquarePen size={18} aria-hidden="true" />
          </CreateFamilyLink>
          <Link className={styles.footerSecondary} href="/login">
            Đăng nhập
          </Link>
        </div>
      </section>

      <div className={styles.footerMain}>
        <div className={styles.footerGrid}>
          <div className={styles.footerBrand}>
            <Link
              href="/"
              className={styles.footerLogo}
              data-nosnippet
              aria-label={`${SITE_BRAND.name} — Trang chủ`}
            >
              <span className={styles.footerMedal}>
                <LogoMark className={styles.logoMark} />
              </span>
              <span>
                <strong>
                  {SITE_BRAND.nameLead} <em>{SITE_BRAND.nameAccent}</em>
                </strong>{' '}
                <small>{SITE_BRAND.tagline}</small>
              </span>
            </Link>
            <p>{SITE_BRAND.description}</p>
            <ul className={styles.footerSocial} aria-label="Mạng xã hội">
              <li>
                <a href={zaloHref(contact)} {...EXTERNAL} aria-label="Zalo">
                  <ZaloIcon size={22} />
                </a>
              </li>
              {contact.facebookUrl ? (
                <li>
                  <a href={contact.facebookUrl} {...EXTERNAL} aria-label="Facebook">
                    <FacebookIcon />
                  </a>
                </li>
              ) : null}
              {contact.youtubeUrl ? (
                <li>
                  <a href={contact.youtubeUrl} {...EXTERNAL} aria-label="YouTube">
                    <YoutubeIcon />
                  </a>
                </li>
              ) : null}
              {contact.tiktokUrl ? (
                <li>
                  <a href={contact.tiktokUrl} {...EXTERNAL} aria-label="TikTok">
                    <TiktokIcon />
                  </a>
                </li>
              ) : null}
              <li>
                <a href={`mailto:${contact.email}`} aria-label="Email">
                  <Mail size={18} aria-hidden="true" />
                </a>
              </li>
            </ul>
            <nav className={styles.footerLinks} aria-label="Liên kết thêm">
              <Link href="/dai-su">Đại Sứ Đời Đời</Link>
              <a href={SITE_POLICY_LINKS.privacy}>Chính sách bảo mật</a>
              <a href={SITE_POLICY_LINKS.terms}>Quy định sử dụng</a>
              <ContactLink>Liên hệ</ContactLink>
            </nav>
          </div>

          {footerValues.map(({ icon: Icon, title, text }) => (
            <article key={title} className={styles.footerValue}>
              <span className={styles.footerMedal}>
                <Icon size={30} aria-hidden="true" />
              </span>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}

          <div className={styles.footerContact}>
            <h3>Liên hệ</h3>
            <ul>
              <li>
                <span>
                  <MapPin size={17} aria-hidden="true" />
                </span>
                {contact.address}
              </li>
              <li>
                <span>
                  <Mail size={17} aria-hidden="true" />
                </span>
                <a href={`mailto:${contact.email}`}>{contact.email}</a>
              </li>
              <li>
                <span>
                  <Phone size={17} aria-hidden="true" />
                </span>
                <a href={phoneHref(contact.phone)}>{displayPhone(contact.phone)}</a>
              </li>
              <li>
                <span>
                  <Clock size={17} aria-hidden="true" />
                </span>
                {contact.hours}
              </li>
            </ul>
          </div>
        </div>

        <div className={styles.footerBottom}>
          <p>
            © {new Date().getFullYear()} {SITE_BRAND.name}. Giữ gìn cội nguồn. Kết nối muôn đời.
          </p>
        </div>
      </div>
    </footer>
  );
}
