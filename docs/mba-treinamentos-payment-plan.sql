begin;
alter table public.mba_training_enrollments
 add column entry_cents integer not null default 0 check(entry_cents>=0),
 add column entry_method text check(entry_method in ('pix','dinheiro','cartao_credito','cartao_debito','boleto','transferencia','outro')),
 add column entry_due_on date,
 add column payment_plan_version integer not null default 0 check(payment_plan_version in (0,1)),
 add constraint mba_training_entry_balance check(entry_cents<=coalesce(agreed_price_cents,0)),
 add constraint mba_training_entry_fields check((entry_cents=0 and entry_method is null and entry_due_on is null) or (entry_cents>0 and entry_method is not null and entry_due_on is not null));
create function public.mba_training_save_payment(p_enrollment uuid,p_price integer,p_entry integer,p_entry_method text,p_entry_due date,p_method text,p_installments integer,p_due date,p_terms text,p_actor uuid) returns uuid
language plpgsql security invoker set search_path='' as $$
declare v_balance integer;
begin
 if p_price is null or p_price<0 or p_price>100000000 or p_entry is null or p_entry<0 or p_entry>p_price then raise exception 'Valor inválido'; end if;
 v_balance:=p_price-p_entry;
 if p_entry>0 and (p_entry>=p_price or p_entry_method is null or p_entry_method not in ('pix','dinheiro','cartao_credito','cartao_debito','boleto','transferencia','outro') or p_entry_due is null) then raise exception 'Entrada inválida'; end if;
 if p_entry=0 and (p_entry_method is not null or p_entry_due is not null) then raise exception 'Entrada inválida'; end if;
 if p_method is null or p_method not in ('pix','dinheiro','cartao_credito','cartao_debito','boleto','transferencia','outro','cortesia') or p_installments is null or p_installments<1 or p_installments>60 then raise exception 'Pagamento inválido'; end if;
 if (p_price=0 and (p_method<>'cortesia' or p_installments<>1 or p_due is not null)) or (p_price>0 and (p_method='cortesia' or p_due is null or v_balance<p_installments)) then raise exception 'Pagamento inválido'; end if;
 if p_method='cartao_debito' and p_installments<>1 then raise exception 'Débito não parcelável'; end if;
 if p_entry>0 and p_due<p_entry_due then raise exception 'Saldo anterior à entrada'; end if;
 update public.mba_training_enrollments set agreed_price_cents=p_price,entry_cents=p_entry,entry_method=p_entry_method,entry_due_on=p_entry_due,payment_method=p_method,payment_installments=p_installments,payment_due_on=p_due,payment_terms=nullif(trim(p_terms),''),payment_plan_version=1,commercial_updated_by=p_actor,commercial_updated_at=now() where id=p_enrollment;
 if not found then raise exception 'Matrícula inexistente'; end if;
 return p_enrollment;
end $$;
create function public.mba_training_enroll_with_payment(p_student uuid,p_session uuid,p_price integer,p_entry integer,p_entry_method text,p_entry_due date,p_method text,p_installments integer,p_due date,p_terms text,p_actor uuid) returns uuid
language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
 v_id:=public.mba_training_enroll(p_student,p_session,p_actor);
 return public.mba_training_save_payment(v_id,p_price,p_entry,p_entry_method,p_entry_due,p_method,p_installments,p_due,p_terms,p_actor);
end $$;
revoke all on function public.mba_training_save_payment(uuid,integer,integer,text,date,text,integer,date,text,uuid),public.mba_training_enroll_with_payment(uuid,uuid,integer,integer,text,date,text,integer,date,text,uuid) from public,anon,authenticated;
grant execute on function public.mba_training_save_payment(uuid,integer,integer,text,date,text,integer,date,text,uuid),public.mba_training_enroll_with_payment(uuid,uuid,integer,integer,text,date,text,integer,date,text,uuid) to service_role;
commit;