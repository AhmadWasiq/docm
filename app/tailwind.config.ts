import type { Config } from "tailwindcss";
import animatePlugin from "tailwindcss-animate";
import { fontFamily } from "tailwindcss/defaultTheme";

export default {
	darkMode: ["class"],
	content: [
		"./pages/**/*.{ts,tsx}",
		"./components/**/*.{ts,tsx}",
		"./app/**/*.{ts,tsx}",
		"./src/**/*.{ts,tsx}",
	],
	prefix: "",
	theme: {
		container: {
			center: true,
			padding: {
				DEFAULT: '1rem',
				sm: '2rem',
				lg: '4rem',
				xl: '5rem',
				'2xl': '6rem'
			},
			screens: {
				sm: '640px',
				md: '768px',
				lg: '1024px',
				xl: '1280px',
				'2xl': '1400px'
			}
		},
		extend: {
			fontFamily: {
				sans: ["Inter", ...fontFamily.sans],
			},
			colors: {
				border: 'hsl(var(--border))',
				input: 'hsl(var(--input))',
				ring: 'hsl(var(--ring))',
				background: 'hsl(var(--background))',
				foreground: 'hsl(var(--foreground))',
				primary: {
					DEFAULT: 'hsl(var(--primary))',
					foreground: 'hsl(var(--primary-foreground))'
				},
				secondary: {
					DEFAULT: 'hsl(var(--secondary))',
					foreground: 'hsl(var(--secondary-foreground))'
				},
				destructive: {
					DEFAULT: 'hsl(var(--destructive))',
					foreground: 'hsl(var(--destructive-foreground))'
				},
				muted: {
					DEFAULT: 'hsl(var(--muted))',
					foreground: 'hsl(var(--muted-foreground))'
				},
				accent: {
					DEFAULT: 'hsl(var(--accent))',
					foreground: 'hsl(var(--accent-foreground))'
				},
				popover: {
					DEFAULT: 'hsl(var(--popover))',
					foreground: 'hsl(var(--popover-foreground))'
				},
				card: {
					DEFAULT: 'hsl(var(--card))',
					foreground: 'hsl(var(--card-foreground))'
				},
				sidebar: {
					DEFAULT: 'hsl(var(--sidebar-background, var(--primary)))',
					foreground: 'hsl(var(--sidebar-foreground, var(--primary-foreground)))',
					primary: 'hsl(var(--sidebar-primary))',
					'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
					accent: 'hsl(var(--sidebar-accent))',
					'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
					border: 'hsl(var(--sidebar-border))',
					ring: 'hsl(var(--sidebar-ring))'
				},
				medical: {
					100: '#E6F0FF',
					200: '#B3D1FF',
					300: '#80B3FF',
					400: '#4D94FF',
					500: '#0F52BA', // bleu principal
					600: '#0D47A1',
					700: '#0A3D87',
					800: '#08326E',
					900: '#052754',
				},
				// Premium blue color palette
				premium: {
					50: '#edf2ff', 
					100: '#dde8ff',
					200: '#c0d1ff',
					300: '#9db1ff',
					400: '#7389fd',
					500: '#4f63fc',
					600: '#3a46f0',
					700: '#2d36db',
					800: '#2631ae',
					900: '#1e2b82',
					950: '#111650'
				}
			},
			borderRadius: {
				lg: 'var(--radius)',
				md: 'calc(var(--radius) - 2px)',
				sm: 'calc(var(--radius) - 4px)'
			},
			keyframes: {
				'accordion-down': {
					from: {
						height: '0'
					},
					to: {
						height: 'var(--radix-accordion-content-height)'
					}
				},
				'accordion-up': {
					from: {
						height: 'var(--radix-accordion-content-height)'
					},
					to: {
						height: '0'
					}
				},
				'pulse-gentle': {
					'0%, 100%': { opacity: '1' },
					'50%': { opacity: '0.8' }
				},
				'fadeIn': {
					from: { opacity: '0' },
					to: { opacity: '1' }
				},
				'loading-progress': {
					'0%': { 
						backgroundPosition: '0% 50%',
						width: '0%'
					},
					'50%': { 
						backgroundPosition: '100% 50%',
						width: '75%'
					},
					'100%': { 
						backgroundPosition: '0% 50%',
						width: '100%'
					}
				},
				'focus-pulse': {
					'0%': { outlineColor: '#3b82f6' },
					'50%': { outlineColor: '#1d4ed8' },
					'100%': { outlineColor: '#3b82f6' }
				}
			},
			animation: {
				'accordion-down': 'accordion-down 0.2s ease-out',
				'accordion-up': 'accordion-up 0.2s ease-out',
				'pulse-gentle': 'pulse-gentle 2s infinite',
				'fadeIn': 'fadeIn 0.5s ease-in-out',
				'loading-progress': 'loading-progress 2s ease-in-out infinite',
				'focus-pulse': 'focus-pulse 1.5s infinite'
			},
			boxShadow: {
				'primary': '0 4px 14px 0 hsla(var(--primary), 0.15)',
				'primary-md': '0 6px 18px 0 hsla(var(--primary), 0.2)',
				'primary-lg': '0 8px 24px 0 hsla(var(--primary), 0.25)',
				'premium': '0 4px 12px rgba(59, 130, 246, 0.15)',
				'premium-md': '0 8px 30px rgba(59, 130, 246, 0.12)',
				'premium-lg': '0 12px 40px rgba(59, 130, 246, 0.1)',
				'premium-xl': '0 20px 80px -20px rgba(66, 71, 218, 0.25)',
				'card': '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px -1px rgba(0, 0, 0, 0.1)',
				'card-hover': '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)'
			}
		}
	},
	plugins: [animatePlugin],
} satisfies Config;
