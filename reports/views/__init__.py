# Re-export every view so urls.py keeps working with the old flat-module API:
#   from . import views
#   views.BranchList.as_view()
# Each resource's views live in their own file beside this one.
from .auth import LoginView, LogoutView, MeView
from .branches import BranchList, BranchDetail
from .users import UserList, UserDetail
from .branch_settings import BranchSettingsList
from .reports import ReportList, ReportDetail, ReportCalculate
from .expenses import ExpenseList, ExpenseDetail
from .orders import OrderList, OrderDetail
