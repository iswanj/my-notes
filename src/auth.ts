import NextAuth from "next-auth";
import type { DefaultSession } from "next-auth";
import GitHub from "next-auth/providers/github";
import { sanitizeCallbackUrl } from "@/lib/auth/callback-url";

declare module "next-auth" {
  interface Session {
    user: DefaultSession["user"] & {
      login?: string;
    };
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [GitHub],
  pages: {
    signIn: "/",
  },
  trustHost: true,
  callbacks: {
    jwt({ token, profile }) {
      if (profile && "login" in profile && typeof profile.login === "string") {
        (token as { login?: string }).login = profile.login;
      }
      return token;
    },
    session({ session, token }) {
      const login = (token as { login?: string }).login;
      if (session.user && login) {
        session.user.login = login;
      }
      if (session.user && token.sub) {
        session.user.id = token.sub;
      }
      return session;
    },
    redirect({ url, baseUrl }) {
      if (url.startsWith("/")) {
        return `${baseUrl}${sanitizeCallbackUrl(url)}`;
      }
      try {
        const target = new URL(url);
        if (target.origin === baseUrl) {
          return `${baseUrl}${sanitizeCallbackUrl(target.pathname)}`;
        }
      } catch {
        // ignore malformed URLs
      }
      return `${baseUrl}/list`;
    },
  },
});