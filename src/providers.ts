import type {PoolClient} from 'pg'
import nodemailer from 'nodemailer'
import { HttpError } from './errors.js'

type Mail={to:string,subject:string,text:string}
export class Providers {
  readonly email=['smtp','test'].includes(process.env.EMAIL_PROVIDER??'')
  readonly siteKey=process.env.TURNSTILE_SECRET_KEY && process.env.TURNSTILE_SITE_KEY || null
  private smtp=process.env.EMAIL_PROVIDER==='smtp'?nodemailer.createTransport(process.env.SMTP_URL):null
  async send(db:PoolClient,mail:Mail) {
    if(this.smtp) await this.smtp.sendMail({...mail,from:process.env.EMAIL_FROM})
    else await db.query('INSERT INTO test_mail(recipient,subject,body) VALUES($1,$2,$3)',[mail.to,mail.subject,mail.text])
  }
  async verify(token:unknown) {
    if(!this.siteKey) return
    if(typeof token!=='string'||!token) throw new HttpError(403)
    const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
      method:'POST',body:new URLSearchParams({secret:process.env.TURNSTILE_SECRET_KEY!,response:token}),
      signal:AbortSignal.timeout(8000)
    }).catch(()=>null)
    if(!response?.ok||!(await response.json()).success) throw new HttpError(403)
  }
}
